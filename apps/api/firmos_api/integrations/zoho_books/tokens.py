"""Everything the Zoho Books connection keeps: Zoho logins (with their tokens), links from Zoho
organisations to the firm's clients, and invitations for clients to connect their own Zoho.

One file, encrypted at rest with a Fernet key from FIRMOS_TOKEN_KEY. A database replaces it once
the platform has one. Tokens never appear in logs, URLs, error messages or API responses."""
from __future__ import annotations

import json
import os
import secrets
import threading
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Iterator

from cryptography.fernet import Fernet, InvalidToken


@dataclass
class Connection:
    """One Zoho login. It can see the organisations that Zoho user belongs to."""
    data_centre: str
    refresh_token: str = field(repr=False)
    access_token: str = field(repr=False)
    access_expires_at: float
    scope: str
    connected_by: str
    connected_at: str
    id: str = field(default_factory=lambda: secrets.token_hex(6))
    via: str = "staff"  # "staff": a firm user signed in; "invite": a client used an invitation
    invite_client_id: str | None = None
    invite_client_name: str | None = None
    organisations: list[dict] = field(default_factory=list)  # [{organization_id, name}] seen at sign-in or last listing

    def public(self) -> dict:
        return {"id": self.id, "data_centre": self.data_centre, "connected_by": self.connected_by,
                "connected_at": self.connected_at, "via": self.via,
                "invite_client": ({"id": self.invite_client_id, "name": self.invite_client_name}
                                  if self.invite_client_id else None),
                "organisations": [dict(o) for o in self.organisations]}


@dataclass
class Link:
    organization_id: str
    organization_name: str
    connection_id: str
    client_id: str
    client_name: str
    linked_by: str
    linked_at: str


@dataclass
class Invite:
    id: str
    token_hash: str = field(repr=False)
    client_id: str = ""
    client_name: str = ""
    created_by: str = ""
    created_at: str = ""
    expires_at: float = 0.0
    used_at: str | None = None
    cancelled: bool = False

    def public(self) -> dict:
        return {"id": self.id, "client_id": self.client_id, "client_name": self.client_name,
                "created_by": self.created_by, "created_at": self.created_at,
                "expires_at": self.expires_at, "used_at": self.used_at, "cancelled": self.cancelled}


@dataclass
class Doc:
    connections: dict[str, Connection] = field(default_factory=dict)
    links: dict[str, Link] = field(default_factory=dict)  # by organization_id
    invites: dict[str, Invite] = field(default_factory=dict)  # by invite id

    def to_json(self) -> bytes:
        return json.dumps({"version": 2,
                           "connections": [asdict(c) for c in self.connections.values()],
                           "links": [asdict(l) for l in self.links.values()],
                           "invites": [asdict(i) for i in self.invites.values()]}).encode()

    @classmethod
    def from_json(cls, raw: bytes) -> "Doc":
        data = json.loads(raw)
        if "version" not in data:  # version 1: the file held one connection
            c = Connection(**data)
            return cls(connections={c.id: c})
        return cls(connections={c["id"]: Connection(**c) for c in data.get("connections", [])},
                   links={l["organization_id"]: Link(**l) for l in data.get("links", [])},
                   invites={i["id"]: Invite(**i) for i in data.get("invites", [])})


class StoreUnreadable(RuntimeError):
    pass


class ZohoStore:
    def __init__(self, path: Path, key: str, legacy: Path | None = None):
        self._path, self._legacy = path, legacy
        self._fernet = Fernet(key.encode() if isinstance(key, str) else key)
        self._lock = threading.RLock()

    def _read(self) -> Doc:
        src = self._path if self._path.is_file() else (self._legacy if self._legacy and self._legacy.is_file() else None)
        if src is None:
            return Doc()
        try:
            return Doc.from_json(self._fernet.decrypt(src.read_bytes()))
        except InvalidToken:
            raise StoreUnreadable("The stored Zoho Books data cannot be decrypted with FIRMOS_TOKEN_KEY") from None

    def _write(self, doc: Doc) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        tmp = self._path.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(self._fernet.encrypt(doc.to_json()))
        os.replace(tmp, self._path)
        if self._legacy and self._legacy.is_file():
            self._legacy.unlink()

    def read(self) -> Doc:
        with self._lock:
            return self._read()

    @contextmanager
    def change(self) -> Iterator[Doc]:
        """Read, let the caller change the document, write it back: one change at a time."""
        with self._lock:
            doc = self._read()
            yield doc
            self._write(doc)

    def connection(self, connection_id: str) -> Connection | None:
        return self.read().connections.get(connection_id)

    def save_connection(self, conn: Connection) -> None:
        with self.change() as doc:
            doc.connections[conn.id] = conn
