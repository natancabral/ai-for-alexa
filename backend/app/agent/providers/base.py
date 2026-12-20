"""Tipos neutros compartilhados por todos os provedores de LLM."""

from typing import Any, Literal, Protocol

from pydantic import BaseModel, Field

TIMEOUT = 60.0


class ToolSpec(BaseModel):
    name: str
    description: str
    parameters: dict[str, Any]


class ToolCall(BaseModel):
    id: str
    name: str
    arguments: dict[str, Any]
    error: str | None = None  # argumentos inválidos vindos do modelo


class Msg(BaseModel):
    role: Literal["user", "assistant", "tool"]
    content: str = ""
    tool_calls: list[ToolCall] = Field(default_factory=list)
    tool_call_id: str | None = None
    name: str | None = None
    # Conteúdo original do provedor (preserva blocos de raciocínio/assinaturas entre passos).
    raw: Any = None
    raw_kind: str | None = None


class LLMResponse(BaseModel):
    text: str | None = None
    tool_calls: list[ToolCall] = Field(default_factory=list)
    raw: Any = None
    raw_kind: str | None = None
    sources: list[str] = Field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    provider_id: int | None = None
    provider_label: str | None = None
    model: str | None = None


class ModelInfo(BaseModel):
    id: str
    label: str
    supports_tools: bool | None = None  # None = a API não informa


class ProviderCaps(BaseModel):
    tools: bool = True
    streaming: bool = False
    vision: bool = False
    context: int | None = None


class ProviderError(Exception):
    def __init__(self, message: str, status: int | None = None, retryable: bool | None = None) -> None:
        super().__init__(message)
        self.status = status
        if retryable is None:
            retryable = status is None or status == 429 or status >= 500 or status == 408
        self.retryable = retryable


class LLMProvider(Protocol):
    model: str
    capabilities: ProviderCaps

    async def chat(self, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse: ...
    async def search(self, system: str, query: str, timezone: str) -> LLMResponse: ...
    async def list_models(self) -> list[ModelInfo]: ...
    async def healthcheck(self) -> tuple[bool, str]: ...


PING_TOOL = ToolSpec(
    name="ping",
    description="Ferramenta de teste. Chame-a quando pedido.",
    parameters={"type": "object", "properties": {"value": {"type": "string"}}, "required": ["value"]},
)


class BaseProvider:
    capabilities = ProviderCaps()
    model: str
    supports_search = False

    async def search(self, system: str, query: str, timezone: str) -> LLMResponse:
        """Pesquisa na internet e responde, sem acesso a nenhuma ferramenta da casa."""
        raise ProviderError("este provedor não faz busca na internet", 400)

    async def chat(self, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse:
        raise NotImplementedError

    async def healthcheck(self) -> tuple[bool, str]:
        """Chamada real com 1 ferramenta falsa: o modelo precisa chamá-la."""
        try:
            response = await self.chat(
                "You are a connectivity test. Always call the ping tool.",
                [Msg(role="user", content="Call the ping tool with value 'ok'.")],
                [PING_TOOL],
            )
        except ProviderError as exc:
            return False, str(exc)
        if any(c.name == "ping" for c in response.tool_calls):
            return True, "Tool calling funcionando."
        return False, "O modelo respondeu, mas não chamou a ferramenta (sem suporte a tool calling)."
