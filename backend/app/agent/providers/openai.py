import json

import openai

from .base import TIMEOUT, BaseProvider, LLMResponse, ModelInfo, Msg, ProviderError, ToolCall, ToolSpec


def to_messages(system: str, messages: list[Msg]) -> list[dict]:
    out: list[dict] = [{"role": "system", "content": system}]
    for msg in messages:
        if msg.role == "tool":
            out.append({"role": "tool", "tool_call_id": msg.tool_call_id, "content": msg.content})
        elif msg.role == "assistant" and msg.tool_calls:
            out.append(
                {
                    "role": "assistant",
                    "content": msg.content or None,
                    "tool_calls": [
                        {
                            "id": c.id,
                            "type": "function",
                            "function": {"name": c.name, "arguments": json.dumps(c.arguments)},
                        }
                        for c in msg.tool_calls
                    ],
                }
            )
        else:
            out.append({"role": msg.role, "content": msg.content})
    return out


def parse_arguments(call_id: str, name: str, raw: str | None) -> ToolCall:
    try:
        arguments = json.loads(raw or "{}")
        if not isinstance(arguments, dict):
            raise ValueError("não é um objeto")
    except ValueError as exc:
        return ToolCall(id=call_id, name=name, arguments={}, error=f"argumentos inválidos: {exc}")
    return ToolCall(id=call_id, name=name, arguments=arguments)


class OpenAIProvider(BaseProvider):
    """OpenAI e todos os endpoints compatíveis com /v1/chat/completions."""

    def __init__(
        self, api_key: str, model: str, base_url: str | None = None, headers: dict[str, str] | None = None
    ) -> None:
        self.model = model
        self.client = openai.AsyncOpenAI(
            api_key=api_key or "not-needed",
            base_url=base_url,
            default_headers=headers,
            timeout=TIMEOUT,
            max_retries=0,
        )

    async def chat(self, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse:
        try:
            response = await self.client.chat.completions.create(
                model=self.model,
                messages=to_messages(system, messages),  # type: ignore[arg-type]
                tools=[{"type": "function", "function": t.model_dump()} for t in tools],  # type: ignore[misc,typeddict-item]
            )
        except openai.APIStatusError as exc:
            raise ProviderError(exc.message, exc.status_code) from None
        except openai.APIError as exc:
            raise ProviderError(str(exc)) from None
        if not response.choices:
            raise ProviderError("resposta vazia do provedor", 502)
        message = response.choices[0].message
        calls = []
        for i, call in enumerate(message.tool_calls or []):
            if function := getattr(call, "function", None):
                calls.append(parse_arguments(call.id or f"call_{i}", function.name, function.arguments))
        usage = response.usage
        return LLMResponse(
            text=message.content or None,
            tool_calls=calls,
            input_tokens=usage.prompt_tokens if usage else 0,
            output_tokens=usage.completion_tokens if usage else 0,
        )

    async def list_models(self) -> list[ModelInfo]:
        try:
            page = await self.client.models.list()
            out = []
            async for model in page:
                # OpenRouter informa os parâmetros suportados por modelo.
                params = (model.model_extra or {}).get("supported_parameters")
                out.append(
                    ModelInfo(
                        id=model.id,
                        label=(model.model_extra or {}).get("name") or model.id,
                        supports_tools=None if params is None else "tools" in params,
                    )
                )
        except openai.APIStatusError as exc:
            raise ProviderError(exc.message, exc.status_code) from None
        except openai.APIError as exc:
            raise ProviderError(str(exc)) from None
        return sorted(out, key=lambda m: m.id)


class AzureOpenAIProvider(OpenAIProvider):
    """O "model" é o nome do deployment."""

    def __init__(self, api_key: str, model: str, endpoint: str, api_version: str) -> None:
        self.model = model
        self.client = openai.AsyncAzureOpenAI(
            api_key=api_key,
            azure_endpoint=endpoint,
            api_version=api_version or "2024-10-21",
            timeout=TIMEOUT,
            max_retries=0,
        )
