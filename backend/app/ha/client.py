"""Cliente do Home Assistant: WebSocket persistente com cache de estados, REST para histórico."""

import asyncio
import json
import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from websockets.asyncio.client import ClientConnection, connect

from .models import Area, Entity
from .registry import Registry

log = logging.getLogger(__name__)

TIMEOUT = 10.0
REGISTRY_EVENTS = ("area_registry_updated", "device_registry_updated", "entity_registry_updated")


class HAError(Exception):
    pass


class HAAuthError(HAError):
    pass


def ws_url(url: str) -> str:
    url = url.rstrip("/")
    if not url.startswith(("http://", "https://")):
        raise HAError("a URL do Home Assistant deve começar com http:// ou https://")
    return "ws" + url.removeprefix("http") + "/api/websocket"


class HAClient:
    def __init__(
        self,
        url: str,
        token: str,
        on_event: Callable[[str, Any], None] | None = None,
        max_backoff: float = 60.0,
    ) -> None:
        self.url = url.rstrip("/")
        self.token = token
        self.on_event = on_event or (lambda *_: None)
        self.max_backoff = max_backoff
        self.registry = Registry()
        self.connected = False
        self.error: str | None = None
        self._states: dict[str, dict] = {}
        self._ws: ClientConnection | None = None
        self._pending: dict[int, asyncio.Future] = {}
        self._next_id = 0
        self._ready = asyncio.Event()
        self._task: asyncio.Task | None = None
        self._refresh: asyncio.Task | None = None

    # --- conexão -----------------------------------------------------------

    async def start(self) -> None:
        """Conecta em background e reconecta sozinho."""
        if self._task is None:
            self._task = asyncio.create_task(self._run())

    async def connect(self, timeout: float = TIMEOUT) -> None:
        """Conecta e espera o cache carregar; levanta HAError se não conseguir."""
        await self.start()
        try:
            await asyncio.wait_for(self._ready.wait(), timeout)
        except TimeoutError:
            raise HAError(self.error or "tempo esgotado ao conectar no Home Assistant") from None

    async def close(self) -> None:
        for task in (self._task, self._refresh):
            if task:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
        self._task = self._refresh = None
        self.connected = False

    async def _run(self) -> None:
        delay = 1.0
        while True:
            try:
                async with connect(ws_url(self.url), max_size=None, open_timeout=TIMEOUT) as ws:
                    self._ws = ws
                    await self._authenticate(ws)
                    reader = asyncio.create_task(self._read(ws))
                    try:
                        await self._load()
                        self.connected, self.error, delay = True, None, 1.0
                        self._ready.set()
                        self.on_event("ha_status", {"connected": True})
                        await reader
                    finally:
                        reader.cancel()
                        await asyncio.gather(reader, return_exceptions=True)
                raise HAError("conexão encerrada")
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # qualquer falha => backoff e tenta de novo
                self.error = str(exc) or type(exc).__name__
                log.warning("Home Assistant indisponível: %s (nova tentativa em %ss)", self.error, delay)
            finally:
                if self.connected:
                    self.on_event("ha_status", {"connected": False})
                self.connected = False
                self._ready.clear()
                self._ws = None
                for future in self._pending.values():
                    if not future.done():
                        future.set_exception(HAError("conexão perdida"))
                self._pending.clear()
            await asyncio.sleep(delay)
            delay = min(delay * 2, self.max_backoff)

    async def _authenticate(self, ws: ClientConnection) -> None:
        hello = json.loads(await asyncio.wait_for(ws.recv(), TIMEOUT))
        if hello.get("type") != "auth_required":
            raise HAError("resposta inesperada do Home Assistant")
        await ws.send(json.dumps({"type": "auth", "access_token": self.token}))
        reply = json.loads(await asyncio.wait_for(ws.recv(), TIMEOUT))
        if reply.get("type") != "auth_ok":
            raise HAAuthError("token do Home Assistant inválido")

    async def _read(self, ws: ClientConnection) -> None:
        async for raw in ws:
            message = json.loads(raw)
            if message.get("type") == "result":
                future = self._pending.pop(message["id"], None)
                if future and not future.done():
                    if message.get("success"):
                        future.set_result(message.get("result"))
                    else:
                        error = message.get("error") or {}
                        future.set_exception(HAError(error.get("message", "erro no Home Assistant")))
            elif message.get("type") == "event":
                self._handle_event(message["event"])

    def _handle_event(self, event: dict) -> None:
        if event.get("event_type") in REGISTRY_EVENTS:
            if self._refresh is None or self._refresh.done():
                self._refresh = asyncio.create_task(self._load_registries())
            return
        if event.get("event_type") != "state_changed":
            return
        data = event["data"]
        entity_id, state = data["entity_id"], data.get("new_state")
        if state is None:
            self._states.pop(entity_id, None)
            return
        self._states[entity_id] = state
        self.on_event(
            "state_changed",
            {"entity_id": entity_id, "state": state["state"], "attributes": state.get("attributes", {})},
        )

    async def _command(self, type_: str, **payload: Any) -> Any:
        ws = self._ws
        if ws is None:
            raise HAError("Home Assistant desconectado")
        self._next_id += 1
        msg_id = self._next_id
        future = asyncio.get_running_loop().create_future()
        self._pending[msg_id] = future
        try:
            await ws.send(json.dumps({"id": msg_id, "type": type_, **payload}))
            return await asyncio.wait_for(future, TIMEOUT)
        except TimeoutError:
            raise HAError("o Home Assistant demorou demais para responder") from None
        finally:
            self._pending.pop(msg_id, None)

    async def _load_registries(self) -> None:
        try:
            areas = await self._command("config/area_registry/list")
            devices = await self._command("config/device_registry/list")
            entities = await self._command("config/entity_registry/list")
        except HAError as exc:  # usuário sem permissão de admin: segue sem áreas
            log.warning("Não foi possível ler os registros do HA: %s", exc)
            return
        self.registry.load(areas, devices, entities)

    async def _load(self) -> None:
        # Assina antes de ler os estados para não perder mudanças no intervalo.
        for event_type in ("state_changed", *REGISTRY_EVENTS):
            await self._command("subscribe_events", event_type=event_type)
        await self._load_registries()
        self._states = {s["entity_id"]: s for s in await self._command("get_states")}

    # --- leitura do cache --------------------------------------------------

    def _to_entity(self, raw: dict) -> Entity:
        entity_id = raw["entity_id"]
        attributes = raw.get("attributes", {})
        return Entity(
            entity_id=entity_id,
            domain=entity_id.split(".", 1)[0],
            name=attributes.get("friendly_name") or entity_id,
            area=self.registry.area_of(entity_id),
            state=raw.get("state", "unknown"),
            attributes=attributes,
            last_changed=raw.get("last_changed") or datetime.now(UTC),
        )

    def get_state(self, entity_id: str) -> Entity | None:
        raw = self._states.get(entity_id)
        return self._to_entity(raw) if raw else None

    def list_entities(self, domain: str | None = None, area: str | None = None) -> list[Entity]:
        out = []
        for entity_id in sorted(self._states):
            if domain and not entity_id.startswith(domain + "."):
                continue
            if self.registry.is_hidden(entity_id):
                continue
            entity = self._to_entity(self._states[entity_id])
            if area and (entity.area or "").casefold() != area.casefold():
                continue
            out.append(entity)
        return out

    def list_areas(self) -> list[Area]:
        return sorted(self.registry.areas.values(), key=lambda a: a.name)

    # --- ações -------------------------------------------------------------

    async def call_service(
        self, domain: str, service: str, entity_ids: list[str], data: dict | None = None
    ) -> dict:
        payload: dict[str, Any] = {"domain": domain, "service": service, "service_data": data or {}}
        if entity_ids:
            payload["target"] = {"entity_id": entity_ids}
        return await self._command("call_service", **payload) or {}

    async def _rest(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            async with httpx.AsyncClient(base_url=self.url, timeout=TIMEOUT) as client:
                response = await client.request(
                    method, path, headers={"Authorization": f"Bearer {self.token}"}, **kwargs
                )
                response.raise_for_status()
                return response.json() if response.content else {}
        except httpx.HTTPError as exc:
            raise HAError(f"falha na API do Home Assistant: {exc}") from None

    async def get_history(self, entity_id: str, hours: int = 24) -> list[dict]:
        start = (datetime.now(UTC) - timedelta(hours=hours)).isoformat()
        result = await self._rest(
            "GET",
            f"/api/history/period/{start}",
            params={"filter_entity_id": entity_id, "minimal_response": "1", "no_attributes": "1"},
        )
        return result[0] if result else []

    async def create_automation(self, automation_id: str, config: dict) -> None:
        await self._rest("POST", f"/api/config/automation/config/{automation_id}", json=config)
        await self.call_service("automation", "reload", [])
