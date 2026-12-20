"""Catálogo de provedores. Um novo provedor OpenAI-compatível = uma linha em PRESETS."""

from typing import Literal

from pydantic import BaseModel

from .anthropic import AnthropicProvider
from .base import LLMProvider, ProviderError
from .gemini import GeminiProvider
from .ollama import OllamaProvider
from .openai import AzureOpenAIProvider, OpenAIProvider
from .openai_compat import OpenAICompatProvider

Kind = Literal["anthropic", "openai", "azure_openai", "gemini", "openai_compat", "ollama"]


class ProviderPreset(BaseModel):
    id: str
    label: str
    kind: Kind
    base_url: str | None = None
    needs_api_key: bool = True
    key_url: str = ""
    suggested_model: str | None = None
    local: bool = False


def _p(id: str, label: str, kind: Kind, **kw) -> ProviderPreset:
    return ProviderPreset(id=id, label=label, kind=kind, **kw)


PRESETS: list[ProviderPreset] = [
    _p(
        "anthropic",
        "Anthropic (Claude)",
        "anthropic",
        key_url="https://console.anthropic.com",
        suggested_model="claude-sonnet-5-5",
    ),
    _p("openai", "OpenAI (ChatGPT)", "openai", key_url="https://platform.openai.com/api-keys"),
    _p("azure_openai", "Azure OpenAI", "azure_openai", key_url="https://portal.azure.com"),
    _p("gemini", "Google Gemini", "gemini", key_url="https://aistudio.google.com/apikey"),
    _p(
        "openrouter",
        "OpenRouter",
        "openai_compat",
        base_url="https://openrouter.ai/api/v1",
        key_url="https://openrouter.ai/keys",
    ),
    _p(
        "groq",
        "Groq",
        "openai_compat",
        base_url="https://api.groq.com/openai/v1",
        key_url="https://console.groq.com/keys",
    ),
    _p(
        "deepseek",
        "DeepSeek",
        "openai_compat",
        base_url="https://api.deepseek.com/v1",
        key_url="https://platform.deepseek.com/api_keys",
    ),
    _p(
        "mistral",
        "Mistral",
        "openai_compat",
        base_url="https://api.mistral.ai/v1",
        key_url="https://console.mistral.ai/api-keys",
    ),
    _p("xai", "xAI (Grok)", "openai_compat", base_url="https://api.x.ai/v1", key_url="https://console.x.ai"),
    _p(
        "ollama",
        "Ollama",
        "ollama",
        base_url="http://localhost:11434",
        needs_api_key=False,
        local=True,
        key_url="https://ollama.com",
    ),
    _p(
        "lmstudio",
        "LM Studio / vLLM / llama.cpp",
        "openai_compat",
        base_url="http://localhost:1234/v1",
        needs_api_key=False,
        local=True,
        key_url="https://lmstudio.ai",
    ),
    _p("custom", "Personalizado (OpenAI-compatível)", "openai_compat", needs_api_key=False),
]

_BY_ID = {p.id: p for p in PRESETS}


def get_preset(preset_id: str) -> ProviderPreset:
    try:
        return _BY_ID[preset_id]
    except KeyError:
        raise ProviderError(f"provedor desconhecido: {preset_id}", 400) from None


def build_provider(
    preset_id: str, api_key: str, model: str, base_url: str | None = None, extra: dict | None = None
) -> LLMProvider:
    preset = get_preset(preset_id)
    url = base_url or preset.base_url
    if preset.needs_api_key and not api_key:
        raise ProviderError("chave de API não informada", 401)
    if preset.kind == "anthropic":
        return AnthropicProvider(api_key, model, base_url=base_url or None)
    if preset.kind == "openai":
        return OpenAIProvider(api_key, model, base_url=base_url or None)
    if preset.kind == "gemini":
        return GeminiProvider(api_key, model)
    if not url:
        raise ProviderError("informe a URL do provedor", 400)
    if not url.startswith(("http://", "https://")):
        raise ProviderError("a URL do provedor deve começar com http:// ou https://", 400)
    if preset.kind == "azure_openai":
        return AzureOpenAIProvider(api_key, model, url, (extra or {}).get("api_version", ""))
    if preset.kind == "ollama":
        return OllamaProvider(model, url)
    return OpenAICompatProvider(api_key, model, url)
