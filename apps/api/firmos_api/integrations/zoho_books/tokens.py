"""Stored Zoho connection, encrypted at rest with a Fernet key taken from FIRMOS_TOKEN_KEY.

Tokens never appear in logs, URLs, error messages or API responses."""
from __future__ import annotations

import json
import os
import threading
from dataclasses import asdict, dataclass, field
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken


@dataclass
class Connection:
    data_centre: str
    refresh_token: str = field(repr=False)
    access_token: str = field(repr=False)
    access_expires_at: float
    scope: str
    connected_by: str
    connected_at: str

    def public(self) -> dict:
        return {"data_centre": self.data_centre, "scope": self.scope,
                "connected_by": self.connected_by, "connected_at": self.connected_at}


class StoreUnreadable(RuntimeError):
    pass


class TokenStore:
    """One encrypted file. A database table replaces it once the platform has one."""

    def __init__(self, path: Path, key: str):
        self._path = path
        self._fernet = Fernet(key.encode() if isinstance(key, str) else key)
        self._lock = threading.Lock()

    def load(self) -> Connection | None:
        with self._lock:
            if not self._path.is_file():
                return None
            try:
                raw = self._fernet.decrypt(self._path.read_bytes())
            except InvalidToken:
                raise StoreUnreadable("The stored Zoho connection cannot be decrypted with FIRMOS_TOKEN_KEY") from None
            return Connection(**json.loads(raw))

    def save(self, conn: Connection) -> None:
        with self._lock:
            self._path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            data = self._fernet.encrypt(json.dumps(asdict(conn)).encode())
            tmp = self._path.with_suffix(".tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(data)
            os.replace(tmp, self._path)

    def delete(self) -> None:
        with self._lock:
            self._path.unlink(missing_ok=True)
