"""Ties settings, the token store and the client together for the routes."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Callable

import httpx

from ...settings import Settings
from . import oauth
from .client import Session, ZohoBooks
from .dc import by_code
from .tokens import TokenStore


class ZohoBooksService:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None,
                 clock: Callable[[], float] = time.time):
        self.settings, self.clock = settings, clock
        self.http = httpx.Client(transport=transport, follow_redirects=False)
        self.states = oauth.StateStore(clock)
        self.store = (TokenStore(settings.data_dir / "zoho-books-connection.bin", settings.token_key)
                      if settings.token_key else None)
        self.cfg = (oauth.ClientConfig(settings.zoho_client_id, settings.zoho_client_secret,
                                       settings.zoho_redirect_uri)
                    if settings.zoho_configured else None)

    @property
    def configured(self) -> bool:
        return self.cfg is not None and self.store is not None

    def default_dc(self):
        return by_code(self.settings.zoho_data_centre)

    def books(self) -> ZohoBooks:
        return ZohoBooks(Session(self.http, self.store, self.cfg, self.clock))

    def now_iso(self) -> str:
        return datetime.fromtimestamp(self.clock(), timezone.utc).isoformat(timespec="seconds")
