"""Home Assistant falso (WebSocket) e LLM falso."""

import json

from websockets.asyncio.server import serve

from app.agent.providers.base import LLMResponse, ToolCall

TOKEN = "token-de-teste"


def state(entity_id: str, value: str, name: str, **attributes) -> dict:
    return {
        "entity_id": entity_id,
        "state": value,
        "attributes": {"friendly_name": name, **attributes},
        "last_changed": "2026-12-14T21:30:00+00:00",
    }


STATES = [
    state("light.luz_da_sala", "off", "Luz da Sala"),
    state("climate.ar_sala", "off", "Ar da Sala", current_temperature=27),
    state("lock.porta", "locked", "Porta da Frente"),
    state("media_player.tv", "off", "TV da Sala"),
    state("sensor.temp", "29", "Temperatura", unit_of_measurement="°C"),
    state("light.oculta", "off", "Bloqueada"),
]
AREAS = [{"area_id": "sala", "name": "Sala"}]
DEVICES = [{"id": "dev1", "area_id": "sala"}]
ENTITIES = [
    {"entity_id": "light.luz_da_sala", "area_id": "sala"},
    {"entity_id": "climate.ar_sala", "device_id": "dev1", "area_id": None},
]


class FakeHA:
    def __init__(self) -> None:
        self.calls: list[dict] = []
        self.sockets: list = []
        self.states = {s["entity_id"]: dict(s) for s in STATES}

    async def __aenter__(self):
        self.server = await serve(self._handle, "127.0.0.1", 0)
        port = self.server.sockets[0].getsockname()[1]
        self.url = f"http://127.0.0.1:{port}"
        return self

    async def __aexit__(self, *exc):
        self.server.close()
        await self.server.wait_closed()

    async def _handle(self, ws):
        self.sockets.append(ws)
        await ws.send(json.dumps({"type": "auth_required"}))
        auth = json.loads(await ws.recv())
        if auth.get("access_token") != TOKEN:
            await ws.send(json.dumps({"type": "auth_invalid"}))
            return
        await ws.send(json.dumps({"type": "auth_ok"}))
        results = {
            "get_states": lambda: list(self.states.values()),
            "config/area_registry/list": lambda: AREAS,
            "config/device_registry/list": lambda: DEVICES,
            "config/entity_registry/list": lambda: ENTITIES,
        }
        async for raw in ws:
            msg = json.loads(raw)
            if msg["type"] == "call_service":
                self.calls.append(msg)
            result = results.get(msg["type"], lambda: {})()
            await ws.send(json.dumps({"id": msg["id"], "type": "result", "success": True, "result": result}))

    async def push(self, entity_id: str, value: str) -> None:
        new = {**self.states[entity_id], "state": value}
        self.states[entity_id] = new
        event = {"event_type": "state_changed", "data": {"entity_id": entity_id, "new_state": new}}
        await self.sockets[-1].send(json.dumps({"id": 1, "type": "event", "event": event}))


def call(name: str, **arguments) -> LLMResponse:
    return LLMResponse(tool_calls=[ToolCall(id="c1", name=name, arguments=arguments)])


def say(text: str) -> LLMResponse:
    return LLMResponse(text=text)


class FakeRouter:
    """Devolve respostas roteirizadas; a última se repete."""

    def __init__(self, *script: LLMResponse) -> None:
        self.script = list(script)
        self.seen: list = []

    def supports_search(self, source):
        return True

    async def search(self, source, system, query, timezone):
        self.searched = query
        return LLMResponse(text="Em cartaz: um filme.", sources=["https://exemplo.test/cinema"])

    async def chat(self, source, system, messages, tools):
        self.offered = [t.name for t in tools]
        self.seen.append((source, system, list(messages)))
        item = self.script.pop(0) if len(self.script) > 1 else self.script[0]
        if isinstance(item, Exception):
            raise item
        return item.model_copy(update={"provider_id": 1, "provider_label": "fake", "model": "fake-1"})
