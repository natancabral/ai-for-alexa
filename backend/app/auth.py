"""Admin único, sessão por cookie, tokens de API e bloqueio por tentativas."""

import hashlib
import secrets
import time
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error, InvalidHashError
from fastapi import HTTPException, Request
from sqlmodel import select

from .store.db import Database
from .store.models import AuthToken, User

COOKIE = "afa_session"
SESSION_TTL = timedelta(days=30)
MAX_ATTEMPTS = 5
LOCK_SECONDS = 300


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Auth:
    def __init__(self, db: Database) -> None:
        self.db = db
        self.hasher = PasswordHasher()
        self._failures: dict[str, list[float]] = {}

    def has_admin(self) -> bool:
        with self.db.session() as s:
            return s.exec(select(User)).first() is not None

    def create_admin(self, username: str, password: str) -> User:
        if len(username.strip()) < 3 or len(password) < 8:
            raise HTTPException(422, "usuário com 3+ caracteres e senha com 8+ caracteres")
        password_hash = self.hasher.hash(password)
        with self.db.session() as s:
            if s.exec(select(User)).first():
                raise HTTPException(409, "o administrador já foi criado")
            user = User(id=1, username=username.strip(), password_hash=password_hash)
            s.add(user)
            s.commit()
        return user

    def check_password(self, password: str) -> bool:
        with self.db.session() as s:
            user = s.exec(select(User)).first()
        try:
            return user is not None and self.hasher.verify(user.password_hash, password)
        except (Argon2Error, InvalidHashError):
            return False

    def set_password(self, password: str) -> str:
        """Troca a senha do administrador e encerra as sessões abertas. Só pela linha de comando."""
        if len(password) < 8:
            raise ValueError("a senha precisa de 8 ou mais caracteres")
        with self.db.session() as s:
            user = s.exec(select(User)).first()
            if user is None:
                raise ValueError("ainda não há administrador: conclua o assistente de instalação")
            user.password_hash = self.hasher.hash(password)
            s.add(user)
            for token in s.exec(select(AuthToken).where(AuthToken.kind == "session")).all():
                s.delete(token)
            s.commit()
            return user.username

    def login(self, username: str, password: str, client: str) -> str:
        now = time.monotonic()
        recent = [t for t in self._failures.get(client, []) if now - t < LOCK_SECONDS]
        if len(recent) >= MAX_ATTEMPTS:
            raise HTTPException(429, "muitas tentativas; aguarde 5 minutos")
        with self.db.session() as s:
            user = s.exec(select(User).where(User.username == username.strip())).first()
        try:
            if user is None:
                self.hasher.hash(password)  # tempo parecido para usuário inexistente
                raise InvalidHashError()
            self.hasher.verify(user.password_hash, password)
        except (Argon2Error, InvalidHashError):
            self._failures[client] = [*recent, now]
            raise HTTPException(401, "usuário ou senha incorretos") from None
        self._failures.pop(client, None)
        return self.issue(user.id or 1, "session")

    def issue(self, user_id: int, kind: str, label: str = "") -> str:
        token = secrets.token_urlsafe(32)
        expires = datetime.now(UTC) + SESSION_TTL if kind == "session" else None
        with self.db.session() as s:
            s.add(
                AuthToken(
                    token_hash=_hash(token), kind=kind, label=label, user_id=user_id, expires_at=expires
                )
            )
            s.commit()
        return token

    def validate(self, token: str | None, kind: str) -> bool:
        if not token:
            return False
        with self.db.session() as s:
            row = s.get(AuthToken, _hash(token))
        if row is None or row.kind != kind:
            return False
        # SQLite devolve datas sem fuso.
        return row.expires_at is None or row.expires_at.replace(tzinfo=UTC) > datetime.now(UTC)

    def revoke(self, token: str) -> None:
        with self.db.session() as s:
            if row := s.get(AuthToken, _hash(token)):
                s.delete(row)
                s.commit()

    def api_tokens(self) -> list[dict]:
        with self.db.session() as s:
            rows = s.exec(select(AuthToken).where(AuthToken.kind == "api")).all()
        return [
            {"id": r.token_hash[:12], "label": r.label, "created_at": r.created_at.isoformat()} for r in rows
        ]

    def revoke_api_token(self, short_id: str) -> None:
        with self.db.session() as s:
            for row in s.exec(select(AuthToken).where(AuthToken.kind == "api")).all():
                if row.token_hash[:12] == short_id:
                    s.delete(row)
            s.commit()

    def authenticated(self, cookie: str | None, authorization: str | None = None) -> bool:
        if authorization and authorization.startswith("Bearer "):
            return self.validate(authorization.removeprefix("Bearer "), "api")
        return self.validate(cookie, "session")


def require_auth(request: Request) -> None:
    auth: Auth = request.app.state.rt.auth
    if not auth.authenticated(request.cookies.get(COOKIE), request.headers.get("authorization")):
        raise HTTPException(401, "faça login")


def require_session(request: Request) -> None:
    """Para operações que um token de API não pode fazer (ex.: criar outros tokens)."""
    auth: Auth = request.app.state.rt.auth
    if not auth.validate(request.cookies.get(COOKIE), "session"):
        raise HTTPException(401, "faça login")
