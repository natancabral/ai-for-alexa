"""Cria a conta ou entra no Home Assistant e gera o token de longa duração."""

import json
import time
from urllib.parse import urlsplit

import httpx
from websockets.asyncio.client import connect

from ..ha.client import TIMEOUT, HAError, ws_url


def _client(url: str) -> httpx.AsyncClient:
    ws_url(url)  # valida o esquema da URL
    return httpx.AsyncClient(base_url=url.rstrip("/"), timeout=TIMEOUT)


# Na instalação pelo app, o Home Assistant é outro contêiner: "localhost" não chega nele.
COMPOSE_URL = "http://homeassistant:8123"


async def _answers(url: str) -> bool:
    try:
        async with httpx.AsyncClient(timeout=3) as http:
            return (await http.get(f"{url}/api/onboarding")).status_code in (200, 401, 404)
    except httpx.HTTPError:
        return False


async def resolve_url(url: str) -> str:
    """Troca um "localhost" sem resposta pelo endereço do Home Assistant no Docker Compose."""
    url = url.rstrip("/")
    if urlsplit(url).hostname in ("localhost", "127.0.0.1") and not await _answers(url):
        if await _answers(COMPOSE_URL):
            return COMPOSE_URL
    return url


async def needs_account(url: str) -> bool:
    """True quando o Home Assistant ainda não tem nenhuma conta."""
    try:
        async with _client(url) as http:
            response = await http.get("/api/onboarding")
            if response.status_code == 404:  # configuração inicial já terminada
                return False
            response.raise_for_status()
            return any(s["step"] == "user" and not s["done"] for s in response.json())
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise HAError("não encontrei um Home Assistant nesse endereço") from None


async def _login(http: httpx.AsyncClient, client_id: str, username: str, password: str) -> str:
    start = await http.post(
        "/auth/login_flow",
        json={"client_id": client_id, "handler": ["homeassistant", None], "redirect_uri": client_id},
    )
    start.raise_for_status()
    step = await http.post(
        f"/auth/login_flow/{start.json()['flow_id']}",
        json={"client_id": client_id, "username": username, "password": password},
    )
    step.raise_for_status()
    result = step.json()
    if result.get("type") == "create_entry":
        return result["result"]
    if result.get("errors"):
        raise HAError("usuário ou senha do Home Assistant incorretos")
    raise HAError("esta conta pede verificação em duas etapas; use a opção de colar o token")


async def _long_lived_token(url: str, access_token: str) -> str:
    async with connect(ws_url(url), open_timeout=TIMEOUT) as ws:
        await ws.recv()  # auth_required
        await ws.send(json.dumps({"type": "auth", "access_token": access_token}))
        if json.loads(await ws.recv()).get("type") != "auth_ok":
            raise HAError("o Home Assistant recusou o acesso")
        await ws.send(
            json.dumps(
                {
                    "id": 1,
                    "type": "auth/long_lived_access_token",
                    # O nome precisa ser único por usuário.
                    "client_name": f"AI for Alexa {int(time.time() * 1000)}",
                    "lifespan": 3650,
                }
            )
        )
        reply = json.loads(await ws.recv())
        if not reply.get("success"):
            raise HAError("o Home Assistant não gerou o token")
        return reply["result"]


async def create_token(url: str, username: str, password: str, language: str) -> str:
    """Cria a primeira conta, se não houver, ou entra com a existente."""
    new = await needs_account(url)
    client_id = url.rstrip("/") + "/"
    try:
        async with _client(url) as http:
            if new:
                created = await http.post(
                    "/api/onboarding/users",
                    json={
                        "client_id": client_id,
                        "name": username,
                        "username": username,
                        "password": password,
                        "language": language,
                    },
                )
                created.raise_for_status()
                code = created.json()["auth_code"]
            else:
                code = await _login(http, client_id, username, password)
            tokens = await http.post(
                "/auth/token",
                data={"grant_type": "authorization_code", "code": code, "client_id": client_id},
            )
            tokens.raise_for_status()
            token = await _long_lived_token(url, tokens.json()["access_token"])
            # A sessão temporária não é mais necessária.
            await http.post("/auth/revoke", data={"token": tokens.json()["refresh_token"]})
            return token
    except HAError:
        raise
    except Exception as exc:
        raise HAError(f"falha ao falar com o Home Assistant: {type(exc).__name__}") from None
