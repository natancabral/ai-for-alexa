"""Configurações do usuário, persistidas em /data. Segredos criptografados."""

import json
import os
from typing import Any, Literal

from dotenv import dotenv_values
from pydantic import BaseModel, Field, field_validator
from sqlmodel import select

from .crypto import Crypto, mask
from .store.db import Database
from .store.models import Setting, now

SECRET_KEYS = {"ha_token", "ha_password", "cloudflare_tunnel_token"}
# Conta do Home Assistant criada pelo app: fora das configurações gerais e preservada no reset.
HA_ACCOUNT_KEYS = ("ha_username", "ha_password")
DEFAULT_DOMAINS = [
    "light",
    "switch",
    "climate",
    "media_player",
    "fan",
    "cover",
    "scene",
    "script",
    "sensor",
    "binary_sensor",
]
ALLOWABLE_DOMAINS = {*DEFAULT_DOMAINS, "lock", "alarm_control_panel", "vacuum", "weather", "humidifier"}


class Slot(BaseModel):
    provider_id: int
    model: str


class Routing(BaseModel):
    main: Slot | None = None
    fast: Slot | None = None
    fallback: list[Slot] = Field(default_factory=list)


class UserSettings(BaseModel):
    """Defaults pensados para um laptop de 8 GB, só CPU."""

    setup_completed: bool = False
    language: Literal["pt-BR", "en"] = "pt-BR"
    ha_url: str = "http://localhost:8123"
    ha_token: str = ""
    ha_username: str = ""
    ha_password: str = ""

    routing: Routing = Field(default_factory=Routing)
    llm_prices: dict[str, tuple[float, float]] = Field(
        default_factory=dict
    )  # "id:modelo" -> US$/1M (in, out)
    web_search: bool = False  # busca na internet (grátis; paga com provedor que já busca)
    agent_max_tool_steps: int = Field(8, ge=1, le=20)
    exposed_domains: list[str] = Field(default_factory=lambda: list(DEFAULT_DOMAINS))
    confirm_domains: list[str] = Field(default_factory=lambda: ["lock", "alarm_control_panel", "cover"])
    blocked_entities: list[str] = Field(default_factory=list)

    voice_enabled: bool = False
    audio_input_device: str = ""
    audio_output_device: str = ""
    wakeword_model: str = "hey_jarvis"
    wakeword_threshold: float = Field(0.5, ge=0.05, le=1)
    whisper_model: Literal["tiny", "base", "small"] = "base"
    whisper_device: Literal["auto", "cpu", "cuda"] = "auto"
    whisper_compute: str = "int8"
    piper_voice: str = "pt_BR-faber-medium"

    alexa_enabled: bool = False
    alexa_skill_id: str = ""
    alexa_public_url: str = ""
    cloudflare_tunnel_token: str = ""
    alexa_tunnel: bool = False  # o servidor abre o acesso da Alexa sozinho

    @field_validator("exposed_domains", "confirm_domains")
    @classmethod
    def _known_domains(cls, value: list[str]) -> list[str]:
        unknown = set(value) - ALLOWABLE_DOMAINS
        if unknown:
            raise ValueError(f"domínios não suportados: {', '.join(sorted(unknown))}")
        return value

    @field_validator("piper_voice")
    @classmethod
    def _voice_name(cls, value: str) -> str:
        parts = value.split("-")
        if len(parts) != 3 or not all(p.replace("_", "").isalnum() for p in parts):
            raise ValueError("voz no formato idioma_PAIS-nome-qualidade")
        return value


class SettingsStore:
    def __init__(self, db: Database, crypto: Crypto, env: dict[str, str] | None = None) -> None:
        self.db = db
        self.crypto = crypto
        # Em desenvolvimento, variáveis de ambiente / .env têm prioridade.
        self.env = (
            env
            if env is not None
            else {k: v for k, v in {**dotenv_values(".env"), **os.environ}.items() if v is not None}
        )

    def _env_overrides(self) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for name, field in UserSettings.model_fields.items():
            key = "AGENT_LANGUAGE" if name == "language" else name.upper()
            raw = self.env.get(key, "")
            if not raw or name in {"routing", "llm_prices", "setup_completed"}:
                continue
            if field.annotation == list[str]:
                out[name] = [p.strip() for p in raw.split(",") if p.strip()]
            else:
                out[name] = raw
        return out

    def _stored(self) -> dict[str, Any]:
        with self.db.session() as s:
            rows = s.exec(select(Setting)).all()
        out = {}
        for row in rows:
            raw = self.crypto.decrypt(row.value) if row.is_secret else row.value
            if raw:
                out[row.key] = json.loads(raw)
        return out

    def load(self) -> UserSettings:
        stored = {k: v for k, v in self._stored().items() if k in UserSettings.model_fields}
        return UserSettings.model_validate({**stored, **self._env_overrides()})

    def get(self, key: str) -> Any:
        return getattr(self.load(), key)

    def set(self, key: str, value: Any) -> None:
        self.update({key: value})

    def update(self, changes: dict[str, Any]) -> UserSettings:
        unknown = set(changes) - set(UserSettings.model_fields)
        if unknown:
            raise ValueError(f"configuração desconhecida: {', '.join(sorted(unknown))}")
        # Segredo mascarado devolvido pelo painel significa "não mudou".
        changes = {k: v for k, v in changes.items() if not (k in SECRET_KEYS and str(v).startswith("••••"))}
        validated = UserSettings.model_validate({**self._stored(), **changes}).model_dump(mode="json")
        with self.db.session() as s:
            for key in changes:
                secret = key in SECRET_KEYS
                raw = json.dumps(validated[key])
                row = s.get(Setting, key) or Setting(key=key, value="")
                row.value = self.crypto.encrypt(raw) if secret else raw
                row.is_secret = secret
                row.updated_at = now()
                s.add(row)
            s.commit()
        return self.load()

    def get_all(self, mask_secrets: bool = True) -> dict[str, Any]:
        data = self.load().model_dump(mode="json", exclude=set(HA_ACCOUNT_KEYS))
        if mask_secrets:
            for key in SECRET_KEYS & data.keys():
                data[key] = mask(data[key])
        return data
