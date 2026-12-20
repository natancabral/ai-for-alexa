"""Configuração de processo (env/compose). Configurações do usuário ficam em settings_store."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    afa_port: int = 9979
    # Porta em que o navegador alcança o Home Assistant instalado junto.
    afa_ha_port: int = 8123
    data_dir: Path = Path("./data")
    log_level: str = "info"
    tz: str = "America/Sao_Paulo"
    afa_secret_key: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
