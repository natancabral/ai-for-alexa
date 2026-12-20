"""SQLite + migrações por versão de schema."""

import json
from datetime import UTC
from pathlib import Path
from typing import Any

from sqlalchemy import event, text
from sqlmodel import Session, SQLModel, col, create_engine, select

from .models import ActionLogRow, Conversation, Message, SchemaVersion, Usage, now

SCHEMA_VERSION = 1
# Para cada versão nova, adicione aqui os comandos SQL que levam da anterior até ela.
MIGRATIONS: dict[int, list[str]] = {}


class Database:
    def __init__(self, data_dir: Path) -> None:
        data_dir.mkdir(parents=True, exist_ok=True)
        self.engine = create_engine(
            f"sqlite:///{data_dir / 'ai-for-alexa.db'}", connect_args={"check_same_thread": False}
        )
        event.listen(self.engine, "connect", lambda conn, _: conn.execute("PRAGMA journal_mode=WAL"))
        self._migrate()

    def _migrate(self) -> None:
        SQLModel.metadata.create_all(self.engine)
        with self.session() as s:
            row = s.exec(select(SchemaVersion)).first()
            current = row.version if row else SCHEMA_VERSION
            for version in range(current + 1, SCHEMA_VERSION + 1):
                for statement in MIGRATIONS.get(version, []):
                    s.execute(text(statement))
            if row is None or row.version != SCHEMA_VERSION:
                if row:
                    s.delete(row)
                s.add(SchemaVersion(version=SCHEMA_VERSION))
            s.commit()

    def session(self) -> Session:
        return Session(self.engine, expire_on_commit=False)

    def wipe(self, keep_settings: tuple[str, ...] = ()) -> None:
        """Apaga todos os dados (conta, configurações, chaves, histórico), mantendo o esquema."""
        with self.engine.begin() as conn:
            for table in reversed(SQLModel.metadata.sorted_tables):
                if table.name == "setting":
                    conn.execute(table.delete().where(table.c.key.not_in(keep_settings)))
                elif table.name != "schema_version":
                    conn.execute(table.delete())
        # DELETE deixa as páginas no arquivo; VACUUM remove as chaves antigas do disco.
        with self.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            conn.execute(text("VACUUM"))
            conn.execute(text("PRAGMA wal_checkpoint(TRUNCATE)"))

    def close(self) -> None:
        self.engine.dispose()

    def add_message(self, conversation_id: str, source: str, role: str, content: str, **meta: Any) -> None:
        with self.session() as s:
            if s.get(Conversation, conversation_id) is None:
                s.add(Conversation(id=conversation_id, source=source))
            s.add(Message(conversation_id=conversation_id, role=role, content=content, **meta))
            s.commit()

    def history(self, conversation_id: str, exchanges: int = 10) -> list[Message]:
        with self.session() as s:
            rows = s.exec(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.id.desc())  # type: ignore[union-attr]
                .limit(exchanges * 2)
            ).all()
        return list(reversed(rows))

    def add_action(self, row: ActionLogRow) -> dict:
        with self.session() as s:
            s.add(row)
            s.commit()
            s.refresh(row)
        return action_to_dict(row)

    def transcript(self, limit: int = 100, source: str | None = None) -> list[dict]:
        """Perguntas e respostas mais recentes (da mais nova para a mais antiga)."""
        query = select(Message, Conversation.source).join(
            Conversation, col(Message.conversation_id) == col(Conversation.id)
        )
        if source:
            query = query.where(col(Conversation.source) == source)
        with self.session() as session:
            rows = session.exec(query.order_by(col(Message.id).desc()).limit(limit)).all()
        return [
            {
                "id": message.id,
                "role": message.role,
                "content": message.content,
                "source": origin,
                "model": message.model,
                "created_at": message.created_at.replace(tzinfo=UTC).isoformat(),
            }
            for message, origin in rows
        ]

    def recent_actions(self, limit: int = 50) -> list[dict]:
        with self.session() as s:
            rows = s.exec(
                select(ActionLogRow).order_by(ActionLogRow.id.desc()).limit(limit)  # type: ignore[union-attr]
            ).all()
        return [action_to_dict(r) for r in rows]

    def add_usage(self, provider_id: int, model: str, input_tokens: int, output_tokens: int) -> None:
        day = now().date().isoformat()
        with self.session() as s:
            row = s.get(Usage, (day, provider_id, model)) or Usage(
                day=day, provider_id=provider_id, model=model
            )
            row.input_tokens += input_tokens
            row.output_tokens += output_tokens
            s.add(row)
            s.commit()

    def usage_for_month(self, month: str) -> list[Usage]:
        with self.session() as s:
            return list(s.exec(select(Usage).where(Usage.day.startswith(month))).all())  # type: ignore[attr-defined]


def action_to_dict(row: ActionLogRow) -> dict:
    return {
        "id": row.id,
        "conversation_id": row.conversation_id,
        "source": row.source,
        "tool": row.tool,
        "args": json.loads(row.args_json),
        "result": json.loads(row.result_json),
        "status": row.status,
        "latency_ms": row.latency_ms,
        "provider": row.provider,
        "model": row.model,
        "created_at": row.created_at.isoformat(),
    }
