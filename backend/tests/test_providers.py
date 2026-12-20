"""Contrato dos provedores com respostas gravadas."""

import json
import re

import httpx
import httpx2
import pytest

from app.agent.providers.base import Msg, ProviderError, ToolSpec
from app.agent.providers.ollama import OllamaProvider
from app.agent.providers.registry import PRESETS, build_provider
from app.agent.providers.router import Router
from app.crypto import Crypto
from app.settings_store import SettingsStore
from app.store.db import Database

TOOL = ToolSpec(name="set_light", description="d", parameters={"type": "object", "properties": {}})


def anthropic_body(calls, text):
    content = [{"type": "text", "text": text}] if text else []
    content += [{"type": "tool_use", "id": f"t{i}", "name": n, "input": a} for i, (n, a) in enumerate(calls)]
    return {
        "id": "m",
        "type": "message",
        "role": "assistant",
        "model": "x",
        "content": content,
        "stop_reason": "end_turn",
        "usage": {"input_tokens": 3, "output_tokens": 2},
    }


def openai_body(calls, text):
    tool_calls = [
        {
            "id": f"t{i}",
            "type": "function",
            "function": {"name": n, "arguments": a if isinstance(a, str) else json.dumps(a)},
        }
        for i, (n, a) in enumerate(calls)
    ]
    return {
        "id": "c",
        "object": "chat.completion",
        "created": 0,
        "model": "x",
        "choices": [
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": text, "tool_calls": tool_calls or None},
            }
        ],
        "usage": {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5},
    }


def ollama_body(calls, text):
    return {
        "message": {
            "role": "assistant",
            "content": text or "",
            "tool_calls": [{"function": {"name": n, "arguments": a}} for n, a in calls],
        },
        "prompt_eval_count": 3,
        "eval_count": 2,
    }


def gemini_body(calls, text):
    parts = [{"text": text}] if text else []
    parts += [{"functionCall": {"name": n, "args": a}} for n, a in calls]
    return {
        "candidates": [{"content": {"role": "model", "parts": parts}}],
        "usageMetadata": {"promptTokenCount": 3, "candidatesTokenCount": 2},
    }


KINDS = {
    "anthropic": ("https://api.anthropic.com/v1/messages", anthropic_body),
    "openai": ("https://api.openai.com/v1/chat/completions", openai_body),
    "openrouter": ("https://openrouter.ai/api/v1/chat/completions", openai_body),
    "ollama": ("http://localhost:11434/api/chat", ollama_body),
    "gemini": (r"https://generativelanguage\.googleapis\.com/.*generateContent", gemini_body),
}


class Route:
    def __init__(self) -> None:
        self.requests: list = []

    @property
    def called(self) -> bool:
        return bool(self.requests)


@pytest.fixture(autouse=True)
def mock(monkeypatch):
    """Intercepta httpx2 (SDKs) e httpx (Ollama). Nada sai para a rede."""
    routes: list[tuple[str, dict, Route]] = []

    def handler(library):
        async def handle(transport, request):
            for pattern, response, route in routes:
                if re.match(pattern, str(request.url)):
                    route.requests.append(request)
                    return library.Response(response["status_code"], json=response["json"], request=request)
            raise AssertionError(f"chamada inesperada: {request.url}")

        return handle

    for library in (httpx, httpx2):
        monkeypatch.setattr(library.AsyncHTTPTransport, "handle_async_request", handler(library))

    def add(kind, **response):
        url, _ = KINDS[kind]
        route = Route()
        routes.append((url if kind == "gemini" else re.escape(url), response, route))
        return route

    return add


@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize(
    "calls,text",
    [
        ([], "olá"),
        ([("set_light", {"on": True})], None),
        ([("set_light", {"on": True}), ("set_light", {"on": False})], None),
    ],
)
async def test_contract(mock, kind, calls, text):
    mock(kind, status_code=200, json=KINDS[kind][1](calls, text))
    provider = build_provider(kind, "k", "modelo")
    response = await provider.chat("sys", [Msg(role="user", content="oi")], [TOOL])
    assert response.text == text
    assert [(c.name, c.arguments) for c in response.tool_calls] == calls
    assert (response.input_tokens, response.output_tokens) == (3, 2)
    if calls:  # o resultado das tools volta no formato do provedor
        history = [
            Msg(role="user", content="oi"),
            Msg(
                role="assistant", tool_calls=response.tool_calls, raw=response.raw, raw_kind=response.raw_kind
            ),
            *[Msg(role="tool", content="{}", tool_call_id=c.id, name=c.name) for c in response.tool_calls],
        ]
        await provider.chat("sys", history, [TOOL])


@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("status,retryable", [(429, True), (503, True), (401, False)])
async def test_errors(mock, kind, status, retryable):
    mock(kind, status_code=status, json={"error": {"code": status, "message": "x", "type": "x"}})
    with pytest.raises(ProviderError) as error:
        await build_provider(kind, "k", "m").chat("s", [Msg(role="user", content="oi")], [TOOL])
    assert error.value.retryable is retryable


async def test_invalid_arguments(mock):
    mock("openai", status_code=200, json=openai_body([("set_light", "{quebrado")], None))
    response = await build_provider("openai", "k", "m").chat("s", [Msg(role="user", content="oi")], [TOOL])
    assert response.tool_calls[0].error


async def test_openrouter_headers(mock):
    route = mock("openrouter", status_code=200, json=openai_body([], "ok"))
    await build_provider("openrouter", "k", "m").chat("s", [Msg(role="user", content="oi")], [TOOL])
    assert route.requests[0].headers["x-title"] == "AI for Alexa"


def test_every_preset_builds():
    for preset in PRESETS:
        build_provider(preset.id, "k", "m", None if preset.base_url else "http://localhost:1/v1")


@pytest.fixture
def router(tmp_path):
    db = Database(tmp_path)
    crypto = Crypto(tmp_path)
    yield Router(db, crypto, SettingsStore(db, crypto, env={}))
    db.close()


def setup_slots(router):
    a = router.save("openai", "A", "k")
    b = router.save("openrouter", "B", "k")
    router.store.set(
        "routing",
        {
            "main": {"provider_id": a.id, "model": "main"},
            "fast": {"provider_id": b.id, "model": "fast"},
            "fallback": [{"provider_id": b.id, "model": "reserva"}],
        },
    )


async def test_router_fallback_and_usage(mock, router):
    setup_slots(router)
    mock("openai", status_code=429, json={"error": {"message": "limite"}})
    mock("openrouter", status_code=200, json=openai_body([], "ok"))
    response = await router.chat("web", "s", [Msg(role="user", content="oi")], [TOOL])
    assert (response.provider_label, response.model) == ("B", "reserva")
    assert router.db.usage_for_month("2")[0].input_tokens == 3
    assert (await router.chat("alexa", "s", [Msg(role="user", content="oi")], [TOOL])).model == "fast"


async def test_router_does_not_fall_back_on_bad_key(mock, router):
    setup_slots(router)
    mock("openai", status_code=401, json={"error": {"message": "chave"}})
    other = mock("openrouter", status_code=200, json=openai_body([], "ok"))
    with pytest.raises(ProviderError):
        await router.chat("web", "s", [Msg(role="user", content="oi")], [TOOL])
    assert not other.called and router.last_error


def test_stored_key_is_not_sent_to_new_url(router):
    row = router.save("custom", "C", "segredo", "http://a.local/v1")
    with pytest.raises(ProviderError):
        router.save("custom", "C", None, "http://b.local/v1", provider_id=row.id)
    assert "segredo" not in router.row(row.id).api_key_enc


async def test_ollama_cai_para_o_host_do_docker(monkeypatch):
    seen = []

    async def send(self, base_url, method, path, **kwargs):
        seen.append(base_url)
        if "localhost" in base_url:
            raise httpx.ConnectError("recusado")
        return {
            "models": [
                {"name": "com", "capabilities": ["tools"]},
                {"name": "sem", "capabilities": ["completion"]},
            ]
        }

    monkeypatch.setattr(OllamaProvider, "_send", send)
    provider = OllamaProvider("-", "http://localhost:11434")
    models = await provider.list_models()
    assert [m.supports_tools for m in models] == [True, False]
    assert provider.base_url == "http://host.docker.internal:11434"
    assert seen == ["http://localhost:11434", "http://host.docker.internal:11434"]
