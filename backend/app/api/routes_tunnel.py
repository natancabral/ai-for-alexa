"""Botão "Ligar a Alexa": abre o acesso sem terminal nem arquivos."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..auth import require_session
from ..runtime import Runtime
from ..tunnel import TunnelError, parse_token
from .deps import runtime

router = APIRouter(prefix="/api/alexa", dependencies=[Depends(require_session)])


class TunnelIn(BaseModel):
    token: str = Field("", max_length=2000)


@router.post("/tunnel")
async def open_tunnel(body: TunnelIn, rt: Runtime = Depends(runtime)) -> dict:
    token = parse_token(body.token)
    if body.token.strip() and not token:
        return {"ok": False, "message": "esse não parece um token de túnel da Cloudflare"}
    if token:
        rt.store.set("cloudflare_tunnel_token", token)
    try:
        url = await rt.open_tunnel()
    except TunnelError as exc:
        return {"ok": False, "message": str(exc)}
    return {"ok": True, "url": url}
