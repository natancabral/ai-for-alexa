import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..agent.providers.base import ModelInfo, ProviderError
from ..agent.providers.registry import PRESETS, ProviderPreset, build_provider, get_preset
from ..auth import require_auth
from ..crypto import mask
from ..runtime import Runtime
from ..settings_store import Routing
from .deps import runtime

router = APIRouter(prefix="/api/llm", dependencies=[Depends(require_auth)])


class ProviderIn(BaseModel):
    preset_id: str
    label: str = Field(default="", max_length=80)
    api_key: str | None = None
    base_url: str | None = None
    extra: dict | None = None
    enabled: bool = True


class TestIn(BaseModel):
    model: str


def provider_out(rt: Runtime, row) -> dict:
    return {
        "id": row.id,
        "preset_id": row.preset_id,
        "label": row.label,
        "base_url": row.base_url,
        "api_key": mask(rt.router.api_key(row)),
        "extra": json.loads(row.extra_json),
        "enabled": row.enabled,
    }


def save_provider(rt: Runtime, body: ProviderIn, provider_id: int | None = None) -> dict:
    try:
        preset = get_preset(body.preset_id)
        row = rt.router.save(
            body.preset_id,
            body.label or preset.label,
            body.api_key,
            body.base_url,
            body.extra,
            provider_id=provider_id,
            enabled=body.enabled,
        )
    except ProviderError as exc:
        raise HTTPException(400, str(exc)) from None
    return provider_out(rt, row)


async def list_models(
    preset_id: str, api_key: str, base_url: str | None, extra: dict | None
) -> list[ModelInfo]:
    try:
        return await build_provider(preset_id, api_key, "-", base_url, extra).list_models()
    except ProviderError as exc:
        raise HTTPException(400, str(exc)) from None


@router.get("/presets")
async def presets() -> list[ProviderPreset]:
    return PRESETS


class ModelsIn(BaseModel):
    preset_id: str
    api_key: str | None = None
    base_url: str | None = None
    extra: dict | None = None


@router.post("/models")
async def preview_models(body: ModelsIn) -> list[ModelInfo]:
    """Modelos de um provedor ainda não salvo."""
    return await list_models(body.preset_id, body.api_key or "", body.base_url, body.extra)


@router.get("/providers")
async def providers(rt: Runtime = Depends(runtime)) -> list[dict]:
    return [provider_out(rt, r) for r in rt.router.rows()]


@router.post("/providers")
async def create(body: ProviderIn, rt: Runtime = Depends(runtime)) -> dict:
    return save_provider(rt, body)


@router.put("/providers/{provider_id}")
async def update(provider_id: int, body: ProviderIn, rt: Runtime = Depends(runtime)) -> dict:
    if rt.router.row(provider_id) is None:
        raise HTTPException(404, "provedor não encontrado")
    return save_provider(rt, body, provider_id)


@router.delete("/providers/{provider_id}")
async def delete(provider_id: int, rt: Runtime = Depends(runtime)) -> dict:
    rt.router.delete(provider_id)
    return {"ok": True}


@router.get("/providers/{provider_id}/models")
async def models(provider_id: int, rt: Runtime = Depends(runtime)) -> list[ModelInfo]:
    row = rt.router.row(provider_id)
    if row is None:
        raise HTTPException(404, "provedor não encontrado")
    return await list_models(row.preset_id, rt.router.api_key(row), row.base_url, json.loads(row.extra_json))


@router.post("/providers/{provider_id}/test")
async def test(provider_id: int, body: TestIn, rt: Runtime = Depends(runtime)) -> dict:
    try:
        ok, message = await rt.router.build(provider_id, body.model).healthcheck()
    except ProviderError as exc:
        ok, message = False, str(exc)
    return {"ok": ok, "message": message}


@router.get("/routing")
async def get_routing(rt: Runtime = Depends(runtime)) -> Routing:
    return rt.settings.routing


@router.put("/routing")
async def put_routing(body: Routing, rt: Runtime = Depends(runtime)) -> Routing:
    ids = {r.id for r in rt.router.rows()}
    slots = [s for s in (body.main, body.fast, *body.fallback) if s]
    if any(s.provider_id not in ids for s in slots):
        raise HTTPException(400, "provedor não cadastrado")
    routing = rt.store.update({"routing": body.model_dump()}).routing
    await rt.apply_changes({"routing"})
    return routing


@router.get("/usage")
async def usage(month: str, rt: Runtime = Depends(runtime)) -> list[dict]:
    prices = rt.settings.llm_prices
    labels = {r.id: r.label for r in rt.router.rows()}
    totals: dict[tuple[int, str], list[int]] = {}
    for row in rt.db.usage_for_month(month):
        total = totals.setdefault((row.provider_id, row.model), [0, 0])
        total[0] += row.input_tokens
        total[1] += row.output_tokens
    out = []
    for (provider_id, model), (tokens_in, tokens_out) in totals.items():
        price = prices.get(f"{provider_id}:{model}")
        cost = (tokens_in * price[0] + tokens_out * price[1]) / 1_000_000 if price else None
        out.append(
            {
                "provider_id": provider_id,
                "provider": labels.get(provider_id, "removido"),
                "model": model,
                "input_tokens": tokens_in,
                "output_tokens": tokens_out,
                "cost": cost,
            }
        )
    return out
