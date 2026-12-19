"""Zoho OAuth 2.0, authorization-code flow for a server-based client.

The spec's own security scheme shows the implicit flow; that flow puts the access token in the
browser and gives no refresh token, so this server uses the code flow Zoho offers for server-based
clients instead. Read-only scopes only: nothing here can change a client's books."""
from __future__ import annotations

import secrets
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable
from urllib.parse import urlencode

import httpx

from .dc import DataCentre, by_accounts_server, check_api_domain
from .tokens import Connection

SCOPES = ("ZohoBooks.settings.READ", "ZohoBooks.accountants.READ")
STATE_TTL_SECONDS = 600


class OAuthError(RuntimeError):
    """Safe to show: never carries a token, a code or the client secret."""


@dataclass(frozen=True)
class ClientConfig:
    client_id: str
    client_secret: str
    redirect_uri: str


@dataclass(frozen=True)
class StateRecord:
    owner: str            # the firm user who started it, or "invite"
    invite_id: str | None  # set when a client started it from an invitation
    expires: float


class StateStore:
    """Single-use, expiring state values. Each is bound to the firm user who started the sign-in,
    or to the invitation a client used."""

    def __init__(self, clock: Callable[[], float] = time.time):
        self._clock = clock
        self._items: dict[str, StateRecord] = {}
        self._lock = threading.Lock()

    def issue(self, owner: str, invite_id: str | None = None) -> str:
        state = secrets.token_urlsafe(32)
        with self._lock:
            now = self._clock()
            self._items = {k: v for k, v in self._items.items() if v.expires > now}
            self._items[state] = StateRecord(owner, invite_id, now + STATE_TTL_SECONDS)
        return state

    def consume(self, state: str | None, user_id: str | None = None) -> StateRecord:
        """Use a state once. For a firm user's sign-in, user_id must be the user who started it."""
        with self._lock:
            item = self._items.pop(state or "", None)
        if item is None:
            raise OAuthError("This sign-in link is not recognised or was already used. Start again.")
        if item.expires <= self._clock():
            raise OAuthError("This sign-in link has expired. Start again.")
        if item.invite_id is None and item.owner != user_id:
            raise OAuthError("This sign-in was started by someone else. Start again.")
        return item


def authorize_url(dc: DataCentre, cfg: ClientConfig, state: str) -> str:
    query = urlencode({
        "response_type": "code",
        "client_id": cfg.client_id,
        "scope": ",".join(SCOPES),
        "redirect_uri": cfg.redirect_uri,
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    })
    return f"{dc.accounts_url}/oauth/v2/auth?{query}"


def _token_request(http: httpx.Client, dc: DataCentre, data: dict) -> dict:
    try:
        res = http.post(f"{dc.accounts_url}/oauth/v2/token", data=data, timeout=20)
    except httpx.HTTPError:
        raise OAuthError("Zoho's sign-in server could not be reached.") from None
    try:
        body = res.json()
    except ValueError:
        body = {}
    if res.status_code != 200 or "error" in body or "access_token" not in body:
        reason = body.get("error") if isinstance(body.get("error"), str) else f"HTTP {res.status_code}"
        raise OAuthError(f"Zoho refused the sign-in ({reason[:60]}).")
    return body


def exchange_code(http: httpx.Client, cfg: ClientConfig, code: str, accounts_server: str,
                  user_name: str, clock: Callable[[], float] = time.time) -> Connection:
    dc = by_accounts_server(accounts_server)
    body = _token_request(http, dc, {
        "grant_type": "authorization_code", "code": code, "client_id": cfg.client_id,
        "client_secret": cfg.client_secret, "redirect_uri": cfg.redirect_uri,
    })
    if not body.get("refresh_token"):
        raise OAuthError("Zoho did not return a refresh token. Remove the app's access in Zoho and connect again.")
    check_api_domain(body.get("api_domain", f"https://{dc.api_host}"), dc)
    now = clock()
    return Connection(
        data_centre=dc.code,
        refresh_token=body["refresh_token"],
        access_token=body["access_token"],
        access_expires_at=now + float(body.get("expires_in", 3600)),
        scope=body.get("scope") or ",".join(SCOPES),
        connected_by=user_name,
        connected_at=datetime.fromtimestamp(now, timezone.utc).isoformat(timespec="seconds"),
    )


def refresh(http: httpx.Client, cfg: ClientConfig, dc: DataCentre, conn: Connection,
            clock: Callable[[], float] = time.time) -> Connection:
    body = _token_request(http, dc, {
        "grant_type": "refresh_token", "refresh_token": conn.refresh_token,
        "client_id": cfg.client_id, "client_secret": cfg.client_secret,
    })
    check_api_domain(body.get("api_domain", f"https://{dc.api_host}"), dc)
    conn.access_token = body["access_token"]
    conn.access_expires_at = clock() + float(body.get("expires_in", 3600))
    return conn


def revoke(http: httpx.Client, dc: DataCentre, conn: Connection) -> bool:
    """Ask Zoho to revoke the refresh token. The token goes in the body, never the URL."""
    try:
        res = http.post(f"{dc.accounts_url}/oauth/v2/token/revoke", data={"token": conn.refresh_token}, timeout=20)
    except httpx.HTTPError:
        return False
    return res.status_code == 200
