"""Zoho Books routes. Read-only: nothing here posts to a client's books."""
from __future__ import annotations

import html
import re
from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

from ..integrations.zoho_books import oauth, trial_balance
from ..integrations.zoho_books.client import NotConnected, RateLimited, ZohoApiError
from ..integrations.zoho_books.dc import UnknownDataCentre, by_code
from ..integrations.zoho_books.service import ZohoBooksService
from ..integrations.zoho_books.tokens import StoreUnreadable
from ..security import User, current_user

router = APIRouter(prefix="/integrations/zoho-books", tags=["Zoho Books"])
ORG_ID = re.compile(r"^[0-9]{1,30}$")


def service(request: Request) -> ZohoBooksService:
    return request.app.state.zoho_books


def configured(svc: ZohoBooksService = Depends(service)) -> ZohoBooksService:
    if not svc.configured:
        raise HTTPException(503, "Zoho Books is not set up on this server. Missing: "
                                 + ", ".join(svc.settings.missing()))
    return svc


def _api_errors(fn):
    try:
        return fn()
    except NotConnected as e:
        raise HTTPException(409, str(e)) from None
    except RateLimited as e:
        headers = {"Retry-After": str(e.retry_after)} if e.retry_after else None
        raise HTTPException(429, str(e), headers=headers) from None
    except (ZohoApiError, oauth.OAuthError, UnknownDataCentre) as e:
        raise HTTPException(502, str(e)) from None
    except StoreUnreadable as e:
        raise HTTPException(500, str(e)) from None


def _page(title: str, message: str, status: int = 200, back: str | None = None) -> HTMLResponse:
    link = (f"<p><a href='{html.escape(back, quote=True)}'>Return to the firm's site</a>, or close this tab.</p>"
            if back else "<p>You can close this tab.</p>")
    body = (f"<!doctype html><meta charset=utf-8><title>{html.escape(title)}</title>"
            "<body style='font:15px system-ui;max-width:34rem;margin:4rem auto;padding:0 1rem'>"
            f"<h1 style='font-size:1.25rem'>{html.escape(title)}</h1><p>{html.escape(message)}</p>{link}")
    return HTMLResponse(body, status_code=status, headers={"Cache-Control": "no-store"})


@router.get("/status")
def status(svc: ZohoBooksService = Depends(service), user: User = Depends(current_user)) -> dict:
    out = {"configured": svc.configured, "missing": svc.settings.missing(),
           "data_centre": svc.settings.zoho_data_centre, "connected": False, "connection": None}
    if svc.store is not None:
        conn = _api_errors(svc.store.load)
        if conn is not None:
            out.update(connected=True, connection=conn.public())
    return out


@router.get("/connect")
def connect(svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)):
    state = svc.states.issue(user.id)
    return RedirectResponse(oauth.authorize_url(svc.default_dc(), svc.cfg, state), status_code=302,
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@router.get("/callback")
def callback(request: Request, svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)):
    q = request.query_params
    if q.get("error"):
        return _page("Zoho Books was not connected", "Access was not granted in Zoho.", 400)
    try:
        svc.states.consume(q.get("state"), user.id)
        code = q.get("code")
        if not code:
            raise oauth.OAuthError("Zoho did not send a sign-in code.")
        accounts_server = q.get("accounts-server") or svc.default_dc().accounts_url
        conn = oauth.exchange_code(svc.http, svc.cfg, code, accounts_server, user.name, svc.clock)
    except (oauth.OAuthError, UnknownDataCentre) as e:
        return _page("Zoho Books was not connected", str(e), 400)
    svc.store.save(conn)
    origin = svc.settings.web_origin
    return _page("Zoho Books connected", f"Read-only access granted ({conn.data_centre.upper()} data centre).",
                 back=f"{origin}/#/integrations/zoho-books" if origin else None)


@router.get("/organizations")
def organizations(svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)) -> dict:
    return {"organizations": _api_errors(lambda: svc.books().list_organizations())}


@router.get("/organizations/{organization_id}/trial-balance")
def get_trial_balance(organization_id: str, svc: ZohoBooksService = Depends(configured),
                      user: User = Depends(current_user)) -> dict:
    if not ORG_ID.match(organization_id):
        raise HTTPException(422, "Organisation id must be digits.")
    fetched_at = svc.now_iso()
    accounts = _api_errors(lambda: svc.books().list_accounts(organization_id))
    tb = trial_balance.build(accounts)
    return {"organization_id": organization_id, "fetched_at": fetched_at, "as_at": "time of reading",
            "status": tb.status, "sign": tb.sign, "parents": tb.parents,
            "debit": tb.debit, "credit": tb.credit, "difference": tb.difference,
            "accounts_read": tb.accounts_read, "zero_balance": tb.zero_balance,
            "unknown_types": tb.unknown_types, "unreadable": tb.unreadable, "readings": tb.readings,
            "rows": [asdict(r) for r in tb.rows], "amounts_in": "paise"}


class DisconnectBody(BaseModel):
    confirm: str


@router.post("/disconnect")
def disconnect(body: DisconnectBody, svc: ZohoBooksService = Depends(configured),
               user: User = Depends(current_user)) -> dict:
    if body.confirm != "disconnect":
        raise HTTPException(400, 'Send {"confirm": "disconnect"} to remove the connection.')
    conn = _api_errors(svc.store.load)
    if conn is None:
        return {"disconnected": False, "revoked_at_zoho": False, "detail": "Zoho Books was not connected."}
    revoked = oauth.revoke(svc.http, by_code(conn.data_centre), conn)
    svc.store.delete()
    return {"disconnected": True, "revoked_at_zoho": revoked,
            "detail": None if revoked else "Removed here, but Zoho did not confirm the revoke: "
                                           "remove the app under Connected Apps in your Zoho account."}
