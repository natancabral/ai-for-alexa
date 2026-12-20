from datetime import UTC, datetime

from sqlmodel import Field, SQLModel


def now() -> datetime:
    return datetime.now(UTC)


class SchemaVersion(SQLModel, table=True):
    __tablename__ = "schema_version"
    version: int = Field(primary_key=True)


class Setting(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: str
    is_secret: bool = False
    updated_at: datetime = Field(default_factory=now)


class LLMProviderRow(SQLModel, table=True):
    __tablename__ = "llm_provider"
    id: int | None = Field(default=None, primary_key=True)
    preset_id: str
    label: str
    base_url: str | None = None
    api_key_enc: str = ""
    extra_json: str = "{}"
    enabled: bool = True
    created_at: datetime = Field(default_factory=now)


class User(SQLModel, table=True):
    __tablename__ = "admin_user"
    id: int | None = Field(default=None, primary_key=True)
    username: str = Field(unique=True)
    password_hash: str
    created_at: datetime = Field(default_factory=now)


class AuthToken(SQLModel, table=True):
    """Sessões de navegador (kind=session) e tokens de API (kind=api). Só o hash é guardado."""

    __tablename__ = "auth_token"
    token_hash: str = Field(primary_key=True)
    kind: str
    label: str = ""
    user_id: int
    expires_at: datetime | None = None
    created_at: datetime = Field(default_factory=now)


class Conversation(SQLModel, table=True):
    id: str = Field(primary_key=True)
    source: str
    created_at: datetime = Field(default_factory=now)


class Message(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    conversation_id: str = Field(index=True)
    role: str
    content: str
    provider: str | None = None
    model: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    created_at: datetime = Field(default_factory=now)


class ActionLogRow(SQLModel, table=True):
    __tablename__ = "action_log"
    id: int | None = Field(default=None, primary_key=True)
    conversation_id: str = Field(index=True)
    source: str
    tool: str
    args_json: str
    result_json: str
    status: str
    latency_ms: int = 0
    provider: str | None = None
    model: str | None = None
    created_at: datetime = Field(default_factory=now)


class Usage(SQLModel, table=True):
    day: str = Field(primary_key=True)
    provider_id: int = Field(primary_key=True)
    model: str = Field(primary_key=True)
    input_tokens: int = 0
    output_tokens: int = 0
