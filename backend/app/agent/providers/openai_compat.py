"""OpenRouter, Groq, DeepSeek, Mistral, xAI, LM Studio, vLLM, llama.cpp e personalizados."""

from ...version import REPO
from .openai import OpenAIProvider


class OpenAICompatProvider(OpenAIProvider):
    def __init__(self, api_key: str, model: str, base_url: str) -> None:
        headers = None
        if "openrouter.ai" in base_url:
            headers = {"HTTP-Referer": f"https://github.com/{REPO}", "X-Title": "AI for Alexa"}
        super().__init__(api_key, model, base_url=base_url, headers=headers)
