"""Saúde, login, configurações, tokens de API e informações do sistema."""

import asyncio
import os
import signal
import time
from typing import Any

import psutil
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError

from ..auth import COOKIE, SESSION_TTL, require_auth, require_session
from ..runtime import Runtime
from ..settings_store import HA_ACCOUNT_KEYS
from ..version import VERSION
from .deps import runtime

public = APIRouter(prefix="/api")
router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class LoginIn(BaseModel):
    username: str = Field(max_length=100)
    password: str = Field(max_length=200)


class ResetIn(BaseModel):
    password: str = Field(max_length=200)


class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=200)


class TokenIn(BaseModel):
    label: str = Field(min_length=1, max_length=60)


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE, token, max_age=int(SESSION_TTL.total_seconds()), httponly=True, samesite="strict", path="/"
    )


@public.get("/health")
async def health(rt: Runtime = Depends(runtime)) -> dict:
    ha = rt.ha
    return {
        "setup_completed": rt.setup_completed,
        "ha": "connected" if ha and ha.connected else "disconnected",
        "llm": rt.router.label,
        "voice": rt.voice is not None and rt.voice.error is None,
        "version": VERSION,
    }


@public.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response, rt: Runtime = Depends(runtime)) -> dict:
    client = request.client.host if request.client else "?"
    set_session_cookie(response, rt.auth.login(body.username, body.password, client))
    return {"ok": True}


@public.post("/auth/logout")
async def logout(request: Request, response: Response, rt: Runtime = Depends(runtime)) -> dict:
    if token := request.cookies.get(COOKIE):
        rt.auth.revoke(token)
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/settings")
async def get_settings(rt: Runtime = Depends(runtime)) -> dict:
    return rt.store.get_all()


@router.put("/settings")
async def put_settings(changes: dict[str, Any], rt: Runtime = Depends(runtime)) -> dict:
    if {"setup_completed", "routing", *HA_ACCOUNT_KEYS} & set(changes):
        raise HTTPException(400, "use as rotas próprias para estas configurações")
    old = rt.settings
    new_url = changes.get("ha_url")
    token = str(changes.get("ha_token") or "")
    if new_url and new_url != old.ha_url and (not token or token.startswith("••••")):
        raise HTTPException(400, "ao mudar a URL do Home Assistant, informe o token novamente")
    try:
        rt.store.update(changes)
    except (ValueError, ValidationError) as exc:
        raise HTTPException(422, str(exc)) from None
    new = rt.settings
    await rt.apply_changes({k for k in changes if getattr(old, k) != getattr(new, k)})
    return rt.store.get_all()


@router.get("/status")
async def status(rt: Runtime = Depends(runtime)) -> dict:
    return {
        "ha_error": rt.ha.error if rt.ha else None,
        "llm_error": rt.router.last_error,
        "voice_error": rt.voice_error or (rt.voice.error if rt.voice else None),
        "voice_status": rt.voice.status if rt.voice else None,
    }


@router.post("/system/restart", dependencies=[Depends(require_session)])
async def restart() -> dict:
    """Encerra o processo; quem o sobe de novo é o `restart: unless-stopped` do Docker."""
    # Só depois de a resposta sair.
    asyncio.get_running_loop().call_later(0.5, os.kill, os.getpid(), signal.SIGTERM)
    return {"ok": True}


@router.post("/system/reset", dependencies=[Depends(require_session)])
async def reset(body: ResetIn, rt: Runtime = Depends(runtime)) -> dict:
    """Volta ao estado de fábrica e reinicia, para abrir o assistente de instalação."""
    # 403 e não 401: senha errada aqui não deve parecer sessão expirada.
    if not rt.auth.check_password(body.password):
        raise HTTPException(403, "senha incorreta")
    # A conta do Home Assistant continua lá: sem a senha, o assistente não conseguiria entrar.
    rt.db.wipe(keep_settings=HA_ACCOUNT_KEYS)
    await restart()
    return {"ok": True}


@router.post("/auth/password", dependencies=[Depends(require_session)])
async def change_password(body: PasswordIn, response: Response, rt: Runtime = Depends(runtime)) -> dict:
    if not rt.auth.check_password(body.current):
        raise HTTPException(403, "senha atual incorreta")
    rt.auth.set_password(body.new)  # encerra todas as sessões
    set_session_cookie(response, rt.auth.issue(1, "session"))
    return {"ok": True}


@router.get("/ha/account", dependencies=[Depends(require_session)])
async def ha_account(rt: Runtime = Depends(runtime)) -> dict:
    """Conta que o app criou no Home Assistant (vazia se a pessoa criou a própria)."""
    s = rt.settings
    port = rt.config.afa_ha_port
    return {"username": s.ha_username, "password": s.ha_password, "url": s.ha_url, "ha_port": port}


@router.get("/system")
async def system(rt: Runtime = Depends(runtime)) -> dict:
    memory = psutil.virtual_memory()
    settings = rt.settings
    profiles = ",".join(["ha", *(["alexa"] if settings.alexa_enabled else [])])
    return {
        "version": VERSION,
        "uptime_seconds": int(time.time() - rt.started_at),
        "ram_used_mb": (memory.total - memory.available) // 2**20,
        "ram_total_mb": memory.total // 2**20,
        "cpu_percent": psutil.cpu_percent(),
        "update_available": rt.update_available,
        "update_command": "~/ai-for-alexa/install.sh",
        "profiles_command": f"cd ~/ai-for-alexa && COMPOSE_PROFILES={profiles} docker compose up -d",
    }


@router.get("/tokens")
async def tokens(rt: Runtime = Depends(runtime)) -> list[dict]:
    return rt.auth.api_tokens()


@router.post("/tokens", dependencies=[Depends(require_session)])
async def create_token(body: TokenIn, rt: Runtime = Depends(runtime)) -> dict:
    return {"token": rt.auth.issue(1, "api", body.label)}


@router.delete("/tokens/{token_id}", dependencies=[Depends(require_session)])
async def delete_token(token_id: str, rt: Runtime = Depends(runtime)) -> dict:
    rt.auth.revoke_api_token(token_id)
    return {"ok": True}
