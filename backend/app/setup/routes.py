"""API do assistente de configuração. Só aceita escrita enquanto o setup não terminou."""

import asyncio
import json
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from ..agent.providers.base import ModelInfo, ProviderError
from ..agent.providers.registry import PRESETS, ProviderPreset, build_provider
from ..api.deps import runtime
from ..api.routes_llm import ProviderIn, list_models, save_provider
from ..api.routes_settings import set_session_cookie
from ..auth import require_auth
from ..ha.client import HAClient, HAError
from ..runtime import Runtime
from ..settings_store import DEFAULT_DOMAINS, Routing
from ..voice.models import WAKEWORDS, download_all
from .discovery import discover
from .ha_account import create_token, needs_account, resolve_url

router = APIRouter(prefix="/setup")
# Duas chamadas ao mesmo tempo tentariam criar a conta duas vezes.
connecting = asyncio.Lock()


def open_setup(rt: Runtime = Depends(runtime)) -> Runtime:
    if rt.setup_completed:
        raise HTTPException(403, "a configuração inicial já foi concluída")
    return rt


def admin(request: Request, rt: Runtime = Depends(open_setup)) -> Runtime:
    """Depois que o admin existe, o restante do assistente exige login."""
    require_auth(request)
    return rt


class AdminIn(BaseModel):
    username: str = Field(max_length=100)
    password: str = Field(max_length=200)
    language: Literal["pt-BR", "en"] = "pt-BR"


class HATestIn(BaseModel):
    url: str
    token: str


class HAUrlIn(BaseModel):
    url: str


class HALoginIn(BaseModel):
    url: str
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class LLMIn(BaseModel):
    preset_id: str
    api_key: str | None = None
    base_url: str | None = None
    model: str | None = None
    extra: dict | None = None


class AudioTestIn(BaseModel):
    input_device: str = ""
    output_device: str = ""
    mode: Literal["record", "play"] = "record"


class CompleteIn(BaseModel):
    ha_url: str
    ha_token: str
    routing: Routing
    exposed_domains: list[str] = Field(default_factory=lambda: list(DEFAULT_DOMAINS))
    confirm_domains: list[str] = Field(default_factory=lambda: ["lock", "alarm_control_panel", "cover"])
    blocked_entities: list[str] = Field(default_factory=list)
    voice_enabled: bool = False
    wakeword_model: str = "hey_jarvis"
    audio_input_device: str = ""
    audio_output_device: str = ""
    alexa_enabled: bool = False
    alexa_skill_id: str = ""
    alexa_public_url: str = ""
    cloudflare_tunnel_token: str = ""


@router.get("/status")
async def status(request: Request, rt: Runtime = Depends(runtime)) -> dict:
    s = rt.settings
    has_admin = rt.auth.has_admin()
    authenticated = rt.auth.authenticated(request.cookies.get("afa_session"))
    return {
        "completed": rt.setup_completed,
        "authenticated": authenticated,
        "language": s.language,
        "alexa_public_url": s.alexa_public_url if authenticated else "",
        "steps": {
            "admin": has_admin,
            "ha": bool(s.ha_token),
            "llm": s.routing.main is not None,
            "exposure": rt.setup_completed,
            "voice": s.voice_enabled,
            "alexa": s.alexa_enabled,
        },
    }


@router.post("/admin")
async def create_admin(body: AdminIn, response: Response, rt: Runtime = Depends(open_setup)) -> dict:
    rt.auth.create_admin(body.username, body.password)
    rt.store.set("language", body.language)
    set_session_cookie(response, rt.auth.issue(1, "session"))
    return {"ok": True}


@router.get("/presets")
async def presets(rt: Runtime = Depends(admin)) -> list[ProviderPreset]:
    return PRESETS


@router.get("/ha/discover")
async def ha_discover(rt: Runtime = Depends(admin)) -> list[str]:
    return await discover()


@router.post("/ha/test")
async def ha_test(body: HATestIn, rt: Runtime = Depends(admin)) -> dict:
    token = rt.settings.ha_token if body.token.startswith("••••") else body.token
    client = HAClient(body.url, token)
    try:
        await client.connect()
        entities = [
            e for e in client.list_entities() if e.domain in DEFAULT_DOMAINS + ["lock", "alarm_control_panel"]
        ]
        areas = client.list_areas()
    except HAError as exc:
        return {"ok": False, "message": str(exc)}
    finally:
        await client.close()
    rt.store.update({"ha_url": body.url.rstrip("/"), "ha_token": token})
    return {
        "ok": True,
        "entities": [e.model_dump(mode="json") for e in entities],
        "areas": [a.name for a in areas],
    }


@router.post("/ha/account")
async def ha_account(body: HAUrlIn, rt: Runtime = Depends(admin)) -> dict:
    try:
        return {"new": await needs_account(await resolve_url(body.url))}
    except HAError:
        return {"new": None}


@router.post("/ha/connect")
async def ha_connect(body: HAUrlIn, rt: Runtime = Depends(admin)) -> dict:
    """Conecta sem perguntar nada: cria a conta do Home Assistant ou usa a que o app já criou."""
    async with connecting:
        port = rt.config.afa_ha_port
        url = await resolve_url(body.url)
        try:
            new = await needs_account(url)
        except HAError as exc:
            return {"ok": False, "url": url, "ha_port": port, "message": str(exc)}
        s = rt.settings
        username, password = s.ha_username, s.ha_password
        if new:
            username, password = "admin", secrets.token_urlsafe(12)
            # Grava antes de criar: se algo falhar no meio, a senha não se perde.
            rt.store.update({"ha_username": username, "ha_password": password})
        elif not (username and password):
            return {"ok": False, "url": url, "ha_port": port, "login": True}
        try:
            token = await create_token(url, username, password, s.language)
        except HAError as exc:
            return {"ok": False, "url": url, "ha_port": port, "login": True, "message": str(exc)}
        result = await ha_test(HATestIn(url=url, token=token), rt)
        return {**result, "url": url, "ha_port": port, "username": username, "password": password}


@router.post("/ha/login")
async def ha_login(body: HALoginIn, rt: Runtime = Depends(admin)) -> dict:
    """Cria a conta (ou entra), gera o token e já testa a conexão."""
    url = await resolve_url(body.url)
    try:
        token = await create_token(url, body.username, body.password, rt.settings.language)
    except HAError as exc:
        return {"ok": False, "message": str(exc)}
    return {**await ha_test(HATestIn(url=url, token=token), rt), "url": url}


@router.post("/llm/models")
async def llm_models(body: LLMIn, rt: Runtime = Depends(admin)) -> list[ModelInfo]:
    return await list_models(body.preset_id, body.api_key or "", body.base_url, body.extra)


@router.post("/llm/test")
async def llm_test(body: LLMIn, rt: Runtime = Depends(admin)) -> dict:
    """Testa o tool calling; se funcionar, cadastra o provedor."""
    try:
        provider = build_provider(
            body.preset_id, body.api_key or "", body.model or "", body.base_url, body.extra
        )
        ok, message = await provider.healthcheck()
    except ProviderError as exc:
        ok, message = False, str(exc)
    if not ok:
        return {"ok": False, "message": message}
    # Testar de novo atualiza o mesmo cadastro em vez de duplicar.
    existing = next(
        (
            r
            for r in rt.router.rows()
            if r.preset_id == body.preset_id and r.base_url == (body.base_url or None)
        ),
        None,
    )
    saved = save_provider(
        rt,
        ProviderIn(preset_id=body.preset_id, api_key=body.api_key, base_url=body.base_url, extra=body.extra),
        existing.id if existing else None,
    )
    return {"ok": True, "message": message, "provider": saved}


@router.get("/audio/devices")
async def audio_devices(rt: Runtime = Depends(admin)) -> dict:
    from ..voice import audio

    try:
        devices = await asyncio.to_thread(audio.list_devices)
    except audio.AudioUnavailable as exc:
        return {"available": False, "message": str(exc), "inputs": [], "outputs": [], "wakewords": WAKEWORDS}
    message = "" if devices["inputs"] else "nenhum microfone encontrado neste servidor"
    return {"available": bool(devices["inputs"]), "message": message, **devices, "wakewords": WAKEWORDS}


@router.post("/audio/test")
async def audio_test(body: AudioTestIn, rt: Runtime = Depends(admin)) -> dict:
    from ..voice import audio

    try:
        if body.mode == "play":
            wav = await asyncio.to_thread(rt.tts().synthesize, "Olá! Esta é a voz da sua casa.")
            await asyncio.to_thread(audio.play_wav, wav, body.output_device)
            return {"ok": True, "text": ""}
        pcm = await asyncio.to_thread(audio.record, 3.0, body.input_device)
        return {"ok": True, "text": await asyncio.to_thread(rt.stt().transcribe, pcm)}
    except Exception as exc:
        return {"ok": False, "text": str(exc)}


@router.get("/models/download")
async def models_download(wakeword: str = "hey_jarvis", rt: Runtime = Depends(admin)) -> StreamingResponse:
    if wakeword not in WAKEWORDS:
        raise HTTPException(400, "palavra de ativação desconhecida")
    settings = rt.settings
    queue: asyncio.Queue = asyncio.Queue()
    loop = asyncio.get_running_loop()
    last = [("", -1)]

    def progress(name: str, percent: int) -> None:
        if (name, percent) != last[0]:
            last[0] = (name, percent)
            loop.call_soon_threadsafe(queue.put_nowait, {"file": name, "percent": percent})

    async def run() -> None:
        try:
            await asyncio.to_thread(
                download_all,
                rt.models_dir,
                wakeword=wakeword,
                voice=settings.piper_voice,
                whisper=settings.whisper_model,
                progress=progress,
            )
            queue.put_nowait({"done": True})
        except Exception as exc:
            queue.put_nowait({"done": True, "error": str(exc)})

    async def stream():
        task = rt.spawn(run())
        while True:
            item = await queue.get()
            yield f"data: {json.dumps(item)}\n\n"
            if item.get("done"):
                break
        await task

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.post("/complete")
async def complete(body: CompleteIn, rt: Runtime = Depends(admin)) -> dict:
    if body.routing.main is None:
        raise HTTPException(400, "escolha o provedor principal")
    ids = {r.id for r in rt.router.rows()}
    if any(
        s.provider_id not in ids for s in (body.routing.main, body.routing.fast, *body.routing.fallback) if s
    ):
        raise HTTPException(400, "provedor não cadastrado")
    try:
        changes = body.model_dump(mode="json")
        # Campo vazio não apaga o que o app de desktop já gravou.
        for key in ("alexa_public_url", "cloudflare_tunnel_token"):
            if not changes[key]:
                del changes[key]
        rt.store.update({**changes, "setup_completed": True})
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    rt.router.reload()
    await rt.apply_changes({"setup_completed", "routing"})
    return {"ok": True}
