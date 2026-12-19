"""Read-only Zoho Books API client. Field and parameter names follow Zoho's Books v3 OpenAPI spec."""
from __future__ import annotations

import threading
import time
from typing import Callable, Iterator

import httpx

from . import oauth
from .dc import by_code
from .tokens import Connection, ZohoStore

REFRESH_MARGIN_SECONDS = 60
PER_PAGE = 200
MAX_PAGES = 100  # 20,000 rows: far beyond any chart of accounts


class NotConnected(RuntimeError):
    pass


class ZohoApiError(RuntimeError):
    """Safe to show: Zoho's own code and message, never a token."""

    def __init__(self, message: str, code: int | None = None, status: int | None = None):
        super().__init__(message)
        self.code, self.status = code, status


class RateLimited(ZohoApiError):
    def __init__(self, retry_after: int | None):
        super().__init__("Zoho's rate limit was reached. Try again shortly.", status=429)
        self.retry_after = retry_after


class Session:
    """Keeps one valid access token for one stored Zoho login, refreshing it when needed."""

    _locks: dict[str, threading.Lock] = {}
    _locks_guard = threading.Lock()

    def __init__(self, http: httpx.Client, store: ZohoStore, cfg: oauth.ClientConfig, connection_id: str,
                 clock: Callable[[], float] = time.time):
        self.http, self.store, self.cfg, self.clock, self.connection_id = http, store, cfg, clock, connection_id
        with Session._locks_guard:
            self._lock = Session._locks.setdefault(connection_id, threading.Lock())

    def connection(self) -> Connection:
        conn = self.store.connection(self.connection_id)
        if conn is None:
            raise NotConnected("That Zoho login is no longer connected.")
        return conn

    def access_token(self, force_refresh: bool = False) -> tuple[str, str]:
        with self._lock:
            conn = self.connection()
            if force_refresh or conn.access_expires_at - REFRESH_MARGIN_SECONDS <= self.clock():
                conn = oauth.refresh(self.http, self.cfg, by_code(conn.data_centre), conn, self.clock)
                with self.store.change() as doc:
                    if conn.id in doc.connections:
                        doc.connections[conn.id].access_token = conn.access_token
                        doc.connections[conn.id].access_expires_at = conn.access_expires_at
            return conn.access_token, by_code(conn.data_centre).api_base


class ZohoBooks:
    def __init__(self, session: Session):
        self.session = session

    def _get(self, path: str, params: dict) -> dict:
        for attempt in (0, 1):
            token, base = self.session.access_token(force_refresh=attempt == 1)
            try:
                res = self.session.http.get(f"{base}{path}", params=params, timeout=30,
                                            headers={"Authorization": f"Zoho-oauthtoken {token}"})
            except httpx.HTTPError:
                raise ZohoApiError("Zoho Books could not be reached.") from None
            if res.status_code == 401:
                if attempt == 0:
                    continue
                raise ZohoApiError("Zoho Books did not accept the connection. Connect again.", status=401)
            if res.status_code == 429:
                after = res.headers.get("Retry-After", "")
                raise RateLimited(int(after) if after.isdigit() else None)
            try:
                body = res.json()
            except ValueError:
                raise ZohoApiError(f"Zoho Books returned an unreadable answer (HTTP {res.status_code}).",
                                   status=res.status_code) from None
            code = body.get("code")
            if res.status_code != 200 or code != 0:
                message = str(body.get("message") or "Zoho Books refused the request.")[:200]
                raise ZohoApiError(message, code=code if isinstance(code, int) else None, status=res.status_code)
            return body
        raise AssertionError("unreachable")

    def _pages(self, path: str, params: dict, key: str) -> Iterator[dict]:
        for page in range(1, MAX_PAGES + 1):
            body = self._get(path, {**params, "page": page, "per_page": PER_PAGE})
            yield from body.get(key) or []
            if not (body.get("page_context") or {}).get("has_more_page"):
                return
        raise ZohoApiError("Zoho Books returned more pages than expected; stopped reading.")

    def list_organizations(self) -> list[dict]:
        body = self._get("/organizations", {})
        return [{"organization_id": str(o.get("organization_id", "")), "name": o.get("name", ""),
                 "is_default_org": bool(o.get("is_default_org")),
                 "currency_code": o.get("currency_code"),
                 "fiscal_year_start_month": o.get("fiscal_year_start_month")}
                for o in body.get("organizations") or []]

    def list_accounts(self, organization_id: str) -> list[dict]:
        return list(self._pages("/chartofaccounts", {
            "organization_id": organization_id, "showbalance": "true", "filter_by": "AccountType.All",
        }, "chartofaccounts"))
