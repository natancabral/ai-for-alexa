import uuid

import httpx

from .base import BaseProvider, LLMResponse, ModelInfo, Msg, ProviderError, ToolCall, ToolSpec
from .openai import parse_arguments

# Modelos locais em CPU são lentos.
TIMEOUT = 180.0
# O padrão do Ollama (4096) corta o contexto da casa sem avisar.
NUM_CTX = 8192


def to_messages(system: str, messages: list[Msg]) -> list[dict]:
    out: list[dict] = [{"role": "system", "content": system}]
    for msg in messages:
        item: dict = {"role": msg.role, "content": msg.content}
        if msg.role == "tool":
            item["tool_name"] = msg.name
        if msg.tool_calls:
            item["tool_calls"] = [
                {"function": {"name": c.name, "arguments": c.arguments}} for c in msg.tool_calls
            ]
        out.append(item)
    return out


class OllamaProvider(BaseProvider):
    def __init__(self, model: str, base_url: str = "http://localhost:11434") -> None:
        self.model = model
        self.base_url = base_url.rstrip("/")

    async def _request(self, method: str, path: str, **kwargs) -> dict:
        try:
            try:
                return await self._send(self.base_url, method, path, **kwargs)
            except httpx.ConnectError:
                host = httpx.URL(self.base_url).host
                if host not in ("localhost", "127.0.0.1"):
                    raise
                # Dentro do Docker, "localhost" é o contêiner: tenta o computador que o hospeda.
                url = str(httpx.URL(self.base_url).copy_with(host="host.docker.internal"))
                data = await self._send(url, method, path, **kwargs)
                self.base_url = url.rstrip("/")
                return data
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"Ollama: {exc.response.text[:200]}", exc.response.status_code) from None
        except (httpx.HTTPError, ValueError) as exc:
            raise ProviderError(f"Ollama não respondeu; confira se ele está aberto. ({exc})") from None

    async def _send(self, base_url: str, method: str, path: str, **kwargs) -> dict:
        async with httpx.AsyncClient(base_url=base_url, timeout=TIMEOUT) as client:
            response = await client.request(method, path, **kwargs)
            response.raise_for_status()
            return response.json()

    async def chat(self, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse:
        data = await self._request(
            "POST",
            "/api/chat",
            json={
                "model": self.model,
                "stream": False,
                # Sem "raciocínio": várias vezes mais rápido, o que a voz exige.
                "think": False,
                # Evita recarregar o modelo a cada pergunta espaçada.
                "keep_alive": "30m",
                "options": {"num_ctx": NUM_CTX},
                "messages": to_messages(system, messages),
                "tools": [{"type": "function", "function": t.model_dump()} for t in tools],
            },
        )
        message = data.get("message", {})
        calls = []
        for call in message.get("tool_calls") or []:
            function = call["function"]
            call_id = f"call_{uuid.uuid4().hex[:8]}"
            arguments = function.get("arguments")
            if isinstance(arguments, dict):
                calls.append(ToolCall(id=call_id, name=function["name"], arguments=arguments))
            else:
                calls.append(parse_arguments(call_id, function["name"], arguments))
        return LLMResponse(
            text=message.get("content") or None,
            tool_calls=calls,
            input_tokens=data.get("prompt_eval_count", 0),
            output_tokens=data.get("eval_count", 0),
        )

    async def list_models(self) -> list[ModelInfo]:
        data = await self._request("GET", "/api/tags")
        return [
            ModelInfo(
                id=m["name"],
                label=m["name"],
                # Sem "tools" o modelo não consegue controlar a casa. Versões antigas não informam.
                supports_tools="tools" in m["capabilities"] if "capabilities" in m else None,
            )
            for m in data.get("models", [])
        ]
