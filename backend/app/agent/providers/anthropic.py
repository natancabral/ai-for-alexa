import anthropic

from .base import TIMEOUT, BaseProvider, LLMResponse, ModelInfo, Msg, ProviderError, ToolCall, ToolSpec

# Folga para modelos que raciocinam antes de chamar ferramentas.
MAX_TOKENS = 4096


def to_messages(messages: list[Msg]) -> list[dict]:
    out: list[dict] = []
    for msg in messages:
        if msg.role == "tool":
            block = {"type": "tool_result", "tool_use_id": msg.tool_call_id, "content": msg.content}
            last = out[-1] if out else None
            if last and last["role"] == "user" and isinstance(last["content"], list):
                last["content"].append(block)
            else:
                out.append({"role": "user", "content": [block]})
        elif msg.role == "assistant" and msg.raw_kind == "anthropic":
            out.append({"role": "assistant", "content": msg.raw})
        elif msg.role == "assistant" and msg.tool_calls:
            content: list[dict] = [{"type": "text", "text": msg.content}] if msg.content else []
            content += [
                {"type": "tool_use", "id": c.id, "name": c.name, "input": c.arguments} for c in msg.tool_calls
            ]
            out.append({"role": "assistant", "content": content})
        else:
            out.append({"role": msg.role, "content": msg.content})
    return out


class AnthropicProvider(BaseProvider):
    supports_search = True

    def __init__(self, api_key: str, model: str, base_url: str | None = None) -> None:
        self.model = model
        self.client = anthropic.AsyncAnthropic(
            api_key=api_key, base_url=base_url, timeout=TIMEOUT, max_retries=0
        )

    async def chat(self, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse:
        try:
            response = await self.client.messages.create(
                model=self.model,
                max_tokens=MAX_TOKENS,
                system=system,
                messages=to_messages(messages),  # type: ignore[arg-type]
                tools=[
                    {"name": t.name, "description": t.description, "input_schema": t.parameters}
                    for t in tools
                ],
            )
        except anthropic.APIStatusError as exc:
            raise ProviderError(exc.message, exc.status_code) from None
        except anthropic.APIError as exc:
            raise ProviderError(str(exc)) from None
        text = "".join(b.text for b in response.content if b.type == "text")
        calls = [
            ToolCall(id=b.id, name=b.name, arguments=dict(b.input or {}))
            for b in response.content
            if b.type == "tool_use"
        ]
        return LLMResponse(
            text=text or None,
            tool_calls=calls,
            raw=[b.model_dump(exclude_none=True) for b in response.content],
            raw_kind="anthropic",
            input_tokens=response.usage.input_tokens,
            output_tokens=response.usage.output_tokens,
        )

    async def search(self, system: str, query: str, timezone: str) -> LLMResponse:
        messages: list = [{"role": "user", "content": query}]
        content: list = []
        tokens_in = tokens_out = 0
        try:
            for _ in range(3):  # pause_turn: a API pede para continuar
                response = await self.client.messages.create(
                    model=self.model,
                    max_tokens=MAX_TOKENS,
                    system=system,
                    messages=messages,
                    tools=[
                        {
                            "type": "web_search_20250305",
                            "name": "web_search",
                            "max_uses": 2,
                            "user_location": {"type": "approximate", "timezone": timezone},
                        }
                    ],
                )
                content += response.content
                tokens_in += response.usage.input_tokens
                tokens_out += response.usage.output_tokens
                if response.stop_reason != "pause_turn":
                    break
                messages.append({"role": "assistant", "content": response.content})
        except anthropic.APIStatusError as exc:
            raise ProviderError(exc.message, exc.status_code) from None
        except anthropic.APIError as exc:
            raise ProviderError(str(exc)) from None
        # O texto antes do último resultado é só o aviso de que vai pesquisar.
        start = max((i + 1 for i, b in enumerate(content) if b.type == "web_search_tool_result"), default=0)
        answer = [b for b in content[start:] if b.type == "text"]
        urls = [c.url for b in answer for c in (b.citations or []) if getattr(c, "url", None)]
        return LLMResponse(
            text="".join(b.text for b in answer).strip() or None,
            sources=list(dict.fromkeys(urls))[:3],
            input_tokens=tokens_in,
            output_tokens=tokens_out,
        )

    async def list_models(self) -> list[ModelInfo]:
        try:
            page = await self.client.models.list(limit=100)
            return [ModelInfo(id=m.id, label=m.display_name or m.id, supports_tools=True) async for m in page]
        except anthropic.APIStatusError as exc:
            raise ProviderError(exc.message, exc.status_code) from None
        except anthropic.APIError as exc:
            raise ProviderError(str(exc)) from None
