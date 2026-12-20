"""Persistência dos provedores, escolha do slot (main/fast) e fallback."""

import json
import logging
from collections.abc import Callable

from sqlmodel import select

from ...crypto import Crypto
from ...settings_store import SettingsStore, Slot
from ...store.db import Database
from ...store.models import LLMProviderRow
from .base import LLMProvider, LLMResponse, Msg, ProviderError, ToolSpec
from .registry import build_provider

log = logging.getLogger(__name__)

# variável de ambiente (só desenvolvimento) -> preset
ENV_KEYS = {
    "ANTHROPIC_API_KEY": "anthropic",
    "OPENAI_API_KEY": "openai",
    "GEMINI_API_KEY": "gemini",
    "OPENROUTER_API_KEY": "openrouter",
    "GROQ_API_KEY": "groq",
    "DEEPSEEK_API_KEY": "deepseek",
    "MISTRAL_API_KEY": "mistral",
    "XAI_API_KEY": "xai",
    "AZURE_OPENAI_API_KEY": "azure_openai",
    "CUSTOM_OPENAI_BASE_URL": "custom",
}


class Router:
    def __init__(
        self,
        db: Database,
        crypto: Crypto,
        store: SettingsStore,
        factory: Callable[..., LLMProvider] = build_provider,
    ) -> None:
        self.db, self.crypto, self.store, self.factory = db, crypto, store, factory
        self._cache: dict[tuple[int, str], LLMProvider] = {}
        self.last_error: str | None = None

    # --- cadastro ----------------------------------------------------------

    def rows(self) -> list[LLMProviderRow]:
        with self.db.session() as s:
            return list(s.exec(select(LLMProviderRow).order_by(LLMProviderRow.id)).all())  # type: ignore[arg-type]

    def row(self, provider_id: int) -> LLMProviderRow | None:
        with self.db.session() as s:
            return s.get(LLMProviderRow, provider_id)

    def save(
        self,
        preset_id: str,
        label: str,
        api_key: str | None = None,
        base_url: str | None = None,
        extra: dict | None = None,
        provider_id: int | None = None,
        enabled: bool = True,
    ) -> LLMProviderRow:
        with self.db.session() as s:
            row = s.get(LLMProviderRow, provider_id) if provider_id else None
            if row is None:
                row = LLMProviderRow(preset_id=preset_id, label=label)
            elif row.api_key_enc and not api_key and (base_url or None) != row.base_url:
                # Nunca reenvia uma chave guardada para uma URL nova.
                raise ProviderError("ao mudar a URL, informe a chave novamente", 400)
            row.preset_id, row.label, row.enabled = preset_id, label, enabled
            row.base_url = base_url or None
            if api_key and not api_key.startswith("••••"):
                row.api_key_enc = self.crypto.encrypt(api_key)
            if extra is not None:
                row.extra_json = json.dumps(extra)
            s.add(row)
            s.commit()
            s.refresh(row)
        self.reload()
        return row

    def delete(self, provider_id: int) -> None:
        with self.db.session() as s:
            if row := s.get(LLMProviderRow, provider_id):
                s.delete(row)
                s.commit()
        routing = self.store.load().routing
        if routing.main and routing.main.provider_id == provider_id:
            routing.main = None
        if routing.fast and routing.fast.provider_id == provider_id:
            routing.fast = None
        routing.fallback = [x for x in routing.fallback if x.provider_id != provider_id]
        self.store.set("routing", routing.model_dump())
        self.reload()

    def api_key(self, row: LLMProviderRow) -> str:
        return self.crypto.decrypt(row.api_key_enc) if row.api_key_enc else ""

    def build(self, provider_id: int, model: str) -> LLMProvider:
        key = (provider_id, model)
        if key not in self._cache:
            row = self.row(provider_id)
            if row is None or not row.enabled:
                raise ProviderError("provedor não cadastrado ou desativado", 400)
            self._cache[key] = self.factory(
                row.preset_id, self.api_key(row), model, row.base_url, json.loads(row.extra_json)
            )
        return self._cache[key]

    def reload(self) -> None:
        self._cache.clear()
        self.last_error = None

    # --- roteamento --------------------------------------------------------

    def slots(self, source: str) -> list[Slot]:
        routing = self.store.load().routing
        primary = routing.fast if source in {"voice", "alexa"} and routing.fast else routing.main
        out = [primary] if primary else []
        out += [s for s in routing.fallback if s not in out]
        return out

    @property
    def label(self) -> str | None:
        slot = self.store.load().routing.main
        row = self.row(slot.provider_id) if slot else None
        return f"{row.label} · {slot.model}" if row and slot else None

    def supports_search(self, source: str) -> bool:
        return self._searcher(source) is not None

    def _searcher(self, source: str) -> Slot | None:
        for slot in self.slots(source):
            try:
                if getattr(self.build(slot.provider_id, slot.model), "supports_search", False):
                    return slot
            except ProviderError:
                continue
        return None

    async def search(self, source: str, system: str, query: str, timezone: str) -> LLMResponse:
        slot = self._searcher(source)
        if slot is None:
            raise ProviderError("nenhum provedor com busca na internet", 400)
        response = await self.build(slot.provider_id, slot.model).search(system, query, timezone)
        row = self.row(slot.provider_id)
        response.provider_id = slot.provider_id
        response.provider_label = row.label if row else str(slot.provider_id)
        response.model = slot.model
        self.db.add_usage(slot.provider_id, slot.model, response.input_tokens, response.output_tokens)
        return response

    async def chat(self, source: str, system: str, messages: list[Msg], tools: list[ToolSpec]) -> LLMResponse:
        slots = self.slots(source)
        if not slots:
            raise ProviderError("nenhum provedor de IA configurado", 400)
        error: ProviderError | None = None
        for slot in slots:
            try:
                provider = self.build(slot.provider_id, slot.model)
                response = await provider.chat(system, messages, tools)
            except ProviderError as exc:
                error = exc
                log.warning("provedor %s (%s) falhou: %s", slot.provider_id, slot.model, exc)
                if not exc.retryable:  # chave inválida etc.: aparece no painel
                    break
                continue
            row = self.row(slot.provider_id)
            response.provider_id = slot.provider_id
            response.provider_label = row.label if row else str(slot.provider_id)
            response.model = slot.model
            self.last_error = None
            self.db.add_usage(slot.provider_id, slot.model, response.input_tokens, response.output_tokens)
            return response
        assert error is not None
        self.last_error = str(error)
        raise error

    # --- semente de desenvolvimento ---------------------------------------

    def seed_from_env(self) -> None:
        env = self.store.env
        for var, preset_id in ENV_KEYS.items():
            if not env.get(var):
                continue
            base_url, extra = None, None
            key = env[var]
            if preset_id == "azure_openai":
                base_url = env.get("AZURE_OPENAI_ENDPOINT")
                extra = {"api_version": env.get("AZURE_OPENAI_API_VERSION", "")}
            if preset_id == "custom":
                base_url, key = env[var], env.get("CUSTOM_OPENAI_API_KEY", "")
            existing = next((r for r in self.rows() if r.preset_id == preset_id), None)
            self.save(
                preset_id,
                f"{preset_id} (env)",
                key or None,
                base_url,
                extra,
                provider_id=existing.id if existing else None,
            )

        def parse(spec: str) -> Slot | None:
            preset_id, _, model = spec.strip().partition(":")
            row = next((r for r in self.rows() if r.preset_id == preset_id), None)
            if row is None and preset_id == "ollama":
                row = self.save("ollama", "ollama (env)", base_url=env.get("OLLAMA_URL"))
            return Slot(provider_id=row.id, model=model) if row and row.id and model else None

        if not any(env.get(k) for k in ("LLM_MAIN", "LLM_FAST", "LLM_FALLBACK")):
            return
        routing = self.store.load().routing
        routing.main = parse(env.get("LLM_MAIN", "")) or routing.main
        routing.fast = parse(env.get("LLM_FAST", "")) or routing.fast
        fallback = [parse(x) for x in env.get("LLM_FALLBACK", "").split(",") if x.strip()]
        routing.fallback = [x for x in fallback if x] or routing.fallback
        self.store.set("routing", routing.model_dump())
