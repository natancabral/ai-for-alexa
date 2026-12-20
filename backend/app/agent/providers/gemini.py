import uuid
from typing import Any

import httpx
from google import genai
from google.genai import errors, types

from .base import TIMEOUT, BaseProvider, LLMResponse, ModelInfo, Msg, ProviderError, ToolCall, ToolSpec

UNSUPPORTED = {"additionalProperties", "$schema", "default", "title"}


def clean_schema(schema: Any) -> Any:
    """Remove campos que o Gemini não aceita."""
    if isinstance(schema, list):
        return [clean_schema(v) for v in schema]
    if not isinstance(schema, dict):
        return schema
    out = {}
    for key, value in schema.items():
        if key in UNSUPPORTED:
            continue
        if key == "properties":  # nomes de propriedades não são palavras-chave
            out[key] = {name: clean_schema(sub) for name, sub in value.items()}
        else:
            out[key] = clean_schema(value)
    if out.get("type") == "object" and not out.get("properties"):
        out.pop("properties", None)
    return out


def to_contents(messages: list[Msg]) -> list[types.Content]:
    out: list[types.Content] = []
    for msg in messages:
        if msg.role == "tool":
            part = types.Part.from_function_response(name=msg.name or "", response={"result": msg.content})
            last = out[-1] if out else None
            if last and last.role == "user" and last.parts and last.parts[-1].function_response:
                last.parts.append(part)
            else:
                out.append(types.Content(role="user", parts=[part]))
        elif msg.role == "assistant" and msg.raw_kind == "gemini":
            out.append(msg.raw)
        elif msg.role == "assistant":
            parts = [types.Part(text=msg.content)] if msg.content else []
            parts += [types.Part.from_function_call(name=c.name, args=c.arguments) for c in msg.tool_calls]
            out.append(types.Content(role="model", parts=parts))
        else:
            out.append(types.Content(role="user", parts=[types.Part(text=msg.content)]))
    return out


class GeminiProvider(BaseProvider):
    def __init__(self, api_key: str, model: str) -> None:
        self.model = model
        self.client = genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=int(TIMEOUT * 1000))
        )

    async def chat(self, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse:
        declarations = [
            types.FunctionDeclaration(
                name=t.name, description=t.description, parameters_json_schema=clean_schema(t.parameters)
            )
            for t in tools
        ]
        config = types.GenerateContentConfig(
            system_instruction=system,
            tools=[types.Tool(function_declarations=declarations)],
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        )
        try:
            response = await self.client.aio.models.generate_content(
                model=self.model, contents=to_contents(messages), config=config
            )
        except errors.APIError as exc:
            status = exc.code
            # O Gemini responde 400 para chave inválida: não deve acionar fallback.
            raise ProviderError(exc.message or str(exc), status) from None
        except (httpx.HTTPError, TimeoutError, OSError) as exc:
            raise ProviderError(str(exc) or type(exc).__name__) from None
        content = response.candidates[0].content if response.candidates else None
        parts = (content.parts if content else None) or []
        text = "".join(p.text for p in parts if p.text and not p.thought)
        calls = [
            ToolCall(
                id=p.function_call.id or f"call_{uuid.uuid4().hex[:8]}",
                name=p.function_call.name or "",
                arguments=dict(p.function_call.args or {}),
            )
            for p in parts
            if p.function_call
        ]
        usage = response.usage_metadata
        return LLMResponse(
            text=text or None,
            tool_calls=calls,
            raw=content,
            raw_kind="gemini" if content else None,
            input_tokens=(usage.prompt_token_count or 0) if usage else 0,
            output_tokens=(usage.candidates_token_count or 0) if usage else 0,
        )

    async def list_models(self) -> list[ModelInfo]:
        try:
            out = []
            async for model in await self.client.aio.models.list():
                if "generateContent" not in (model.supported_actions or ["generateContent"]):
                    continue
                model_id = (model.name or "").removeprefix("models/")
                out.append(ModelInfo(id=model_id, label=model.display_name or model_id))
            return out
        except errors.APIError as exc:
            raise ProviderError(exc.message or str(exc), exc.code) from None
        except (httpx.HTTPError, OSError) as exc:
            raise ProviderError(str(exc)) from None
