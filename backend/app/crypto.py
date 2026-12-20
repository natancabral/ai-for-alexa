"""Criptografia de segredos em repouso (Fernet)."""

import base64
import hashlib
import os
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken


class Crypto:
    def __init__(self, data_dir: Path, secret: str = "") -> None:
        if secret:
            key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode()).digest())
        else:
            key = self._load_or_create(data_dir / "secret.key")
        self._fernet = Fernet(key)

    @staticmethod
    def _load_or_create(path: Path) -> bytes:
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            return path.read_bytes().strip()
        key = Fernet.generate_key()
        with os.fdopen(fd, "wb") as handle:
            handle.write(key)
        return key

    def encrypt(self, value: str) -> str:
        return self._fernet.encrypt(value.encode()).decode()

    def decrypt(self, token: str) -> str:
        try:
            return self._fernet.decrypt(token.encode()).decode()
        except InvalidToken:
            # Chave trocada: o segredo precisa ser informado de novo.
            return ""


def mask(value: str) -> str:
    if not value:
        return ""
    return "••••" + (value[-4:] if len(value) > 8 else "")
