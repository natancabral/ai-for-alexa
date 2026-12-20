"""Conferência do que precisa estar certo para o servidor e a Alexa funcionarem."""

import json
import re
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends

from ..auth import require_auth
from ..runtime import Runtime
from .deps import runtime

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


def _item(name: str, ok: bool, bad: str, extra: str = "") -> dict:
    return {"id": name, "status": "ok" if ok else "fail", "note": "ok" if ok else bad, "extra": extra}


def _warn(name: str, note: str) -> dict:
    return {"id": name, "status": "warn", "note": note, "extra": ""}


def last_request(log: Path) -> tuple[bool, str] | None:
    """Último pedido da Alexa nos registros: (aceito, horário)."""
    if not log.exists():
        return None
    last = None
    for line in log.read_text(errors="ignore").splitlines():
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if entry.get("logger") != "app.alexa.skill":
            continue
        msg = entry.get("msg", "")
        if msg.startswith("alexa: "):
            last = (True, entry["ts"])
        elif "rejeitada" in msg and not re.search("user-agent=(curl|node|undici|python)", msg):
            last = (False, entry["ts"])
    return last


async def reaches(endpoint: str) -> bool:
    """Sem assinatura, um servidor pronto recusa com 400: prova de que o pedido chegou nele."""
    try:
        async with httpx.AsyncClient(timeout=12) as http:
            response = await http.post(endpoint, json={})
    except httpx.HTTPError:
        return False
    return response.status_code == 400 or (
        response.status_code == 404 and "skill desativada" in response.text
    )


@router.get("/checklist")
async def checklist(rt: Runtime = Depends(runtime)) -> list[dict]:
    s = rt.settings
    error = rt.router.last_error
    items = [
        _item("ha", bool(rt.ha and rt.ha.connected), "ha"),
        _item("ai", s.routing.main is not None and not error, "ai", error or ""),
    ]
    if not s.alexa_enabled:
        return [*items, _warn("alexa", "alexaOff")]
    base = s.alexa_public_url.strip().rstrip("/").removesuffix("/alexa")
    if base.startswith("https://"):
        endpoint = f"{base}/alexa"
        items.append(_item("public", await reaches(endpoint), "public", endpoint))
    else:
        items.append(_warn("public", "noUrl"))
    items.append(_item("skill", bool(s.alexa_skill_id.strip()), "skill"))
    last = last_request(rt.config.data_dir / "logs" / "ai-for-alexa.log")
    items.append(_item("request", last[0], "rejected", last[1]) if last else _warn("request", "noRequest"))
    return items
