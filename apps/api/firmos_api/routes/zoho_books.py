"""Zoho Books routes. Read-only towards Zoho: nothing here posts to a client's books.

Firm routes need a firm user (only the local developer until staff sign-in exists). The two
invitation routes are for clients, who are not firm users: they need a valid invitation instead."""
from __future__ import annotations

import html
from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

from ..integrations.zoho_books import oauth, trial_balance
from ..integrations.zoho_books.client import NotConnected, RateLimited, ZohoApiError
from ..integrations.zoho_books.dc import UnknownDataCentre
from ..integrations.zoho_books.service import ORG_ID, Invalid, NotFound, ZohoBooksService
from ..integrations.zoho_books.tokens import StoreUnreadable
from ..security import LOCAL_DEVELOPER, User, current_user

router = APIRouter(prefix="/integrations/zoho-books", tags=["Zoho Books"])
PREFIX = "/integrations/zoho-books"


def service(request: Request) -> ZohoBooksService:
    return request.app.state.zoho_books


def development_only(request: Request) -> None:
    if request.app.state.settings.env != "development":
        raise HTTPException(501, "This server is not ready to run outside development.")


def configured(svc: ZohoBooksService = Depends(service)) -> ZohoBooksService:
    if not svc.configured:
        raise HTTPException(503, "Zoho Books is not set up on this server. Missing: " + ", ".join(svc.settings.missing()))
    return svc


def _call(fn):
    try:
        return fn()
    except NotConnected as e:
        raise HTTPException(409, str(e)) from None
    except NotFound as e:
        raise HTTPException(404, str(e)) from None
    except Invalid as e:
        raise HTTPException(422, str(e)) from None
    except RateLimited as e:
        raise HTTPException(429, str(e), headers={"Retry-After": str(e.retry_after)} if e.retry_after else None) from None
    except (ZohoApiError, oauth.OAuthError, UnknownDataCentre) as e:
        raise HTTPException(502, str(e)) from None
    except StoreUnreadable as e:
        raise HTTPException(500, str(e)) from None


def _org(org_id: str) -> str:
    if not ORG_ID.match(org_id):
        raise HTTPException(422, "Organisation id must be digits.")
    return org_id


def _page(title: str, paragraphs: list[str], status: int = 200, action: tuple[str, str] | None = None,
          back: str | None = None) -> HTMLResponse:
    body = "".join(f"<p>{html.escape(p)}</p>" for p in paragraphs)
    if action:
        body += (f"<p><a href='{html.escape(action[1], quote=True)}' style='display:inline-block;background:#1e3a8a;"
                 f"color:#fff;padding:.6rem 1rem;border-radius:6px;text-decoration:none'>{html.escape(action[0])}</a></p>")
    body += (f"<p><a href='{html.escape(back, quote=True)}'>Return to the firm's site</a>, or close this tab.</p>"
             if back else "<p>You can close this tab.</p>")
    doc = (f"<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
           f"<meta name=referrer content=no-referrer><title>{html.escape(title)}</title>"
           "<body style='font:15px/1.5 system-ui;max-width:36rem;margin:4rem auto;padding:0 1rem;color:#1e293b'>"
           f"<h1 style='font-size:1.25rem'>{html.escape(title)}</h1>{body}")
    return HTMLResponse(doc, status_code=status, headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
                                                          "X-Frame-Options": "DENY"})


# ---- status and logins -------------------------------------------------------------------

@router.get("/status")
def status(svc: ZohoBooksService = Depends(service), user: User = Depends(current_user)) -> dict:
    out = {"configured": svc.configured, "missing": svc.settings.missing(),
           "data_centre": svc.settings.zoho_data_centre, "connections": [], "open_invites": 0}
    if svc.store is not None:
        doc = _call(svc.store.read)
        out["connections"] = [c.public() for c in doc.connections.values()]
        out["open_invites"] = sum(1 for i in svc.invites() if i["state"] == "open")
    return out


@router.get("/connect")
def connect(svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)):
    state = svc.states.issue(user.id)
    return RedirectResponse(oauth.authorize_url(svc.default_dc(), svc.cfg, state), status_code=302,
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@router.get("/callback", dependencies=[Depends(development_only)])
def callback(request: Request, svc: ZohoBooksService = Depends(configured)):
    q = request.query_params
    if q.get("error"):
        return _page("Zoho Books was not connected", ["Access was not granted in Zoho."], 400)
    try:
        # A firm user's sign-in must come back to the same user; until sign-in exists that is the local developer.
        record = svc.states.consume(q.get("state"), LOCAL_DEVELOPER.id)
        code = q.get("code")
        if not code:
            raise oauth.OAuthError("Zoho did not send a sign-in code.")
        invite = svc.use_invite(record.invite_id) if record.invite_id else None
        conn = oauth.exchange_code(svc.http, svc.cfg, code, q.get("accounts-server") or svc.default_dc().accounts_url,
                                   f"{invite.client_name} (invitation)" if invite else LOCAL_DEVELOPER.name, svc.clock)
    except (oauth.OAuthError, UnknownDataCentre, Invalid) as e:
        return _page("Zoho Books was not connected", [str(e)], 400)
    if invite:
        conn.via, conn.invite_client_id, conn.invite_client_name = "invite", invite.client_id, invite.client_name
    conn = svc.add_connection(conn)
    names = ", ".join(o["name"] for o in conn.organisations) or "none yet"
    if invite:
        return _page("Thank you: Zoho Books is connected", [
            f"{svc.settings.firm_name} can now read your Zoho Books. They cannot change anything in it.",
            f"Organisations this Zoho login can see: {names}. The firm confirms which one belongs to {invite.client_name}.",
            "You can withdraw access at any time in your Zoho account, under Connected Apps."])
    origin = svc.settings.web_origin
    return _page("Zoho Books connected", [f"Read-only access granted ({conn.data_centre.upper()} data centre).",
                                          f"Organisations this login can see: {names}."],
                 back=f"{origin}/#/integrations/zoho-books" if origin else None)


class Confirm(BaseModel):
    confirm: str


@router.post("/connections/{connection_id}/disconnect")
def disconnect(connection_id: str, body: Confirm, svc: ZohoBooksService = Depends(configured),
               user: User = Depends(current_user)) -> dict:
    if body.confirm != "disconnect":
        raise HTTPException(400, 'Send {"confirm": "disconnect"} to remove the login.')
    return _call(lambda: svc.disconnect(connection_id))


# ---- organisations and links ---------------------------------------------------------------

@router.get("/organizations")
def organizations(svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)) -> dict:
    listing = _call(svc.organisations)
    return {"organizations": listing.organisations, "problems": listing.problems}


class LinkBody(BaseModel):
    client_id: str
    client_name: str


@router.put("/organizations/{organization_id}/link")
def link(organization_id: str, body: LinkBody, svc: ZohoBooksService = Depends(configured),
         user: User = Depends(current_user)) -> dict:
    org = _org(organization_id)
    return asdict(_call(lambda: svc.link(org, body.client_id, body.client_name, user.name)))


@router.delete("/organizations/{organization_id}/link")
def unlink(organization_id: str, svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)) -> dict:
    return {"unlinked": _call(lambda: svc.unlink(_org(organization_id)))}


@router.get("/clients/{client_id}/organizations")
def client_organisations(client_id: str, svc: ZohoBooksService = Depends(configured),
                         user: User = Depends(current_user)) -> dict:
    return {"organizations": _call(lambda: svc.client_links(client_id))}


@router.get("/organizations/{organization_id}/trial-balance")
def get_trial_balance(organization_id: str, svc: ZohoBooksService = Depends(configured),
                      user: User = Depends(current_user)) -> dict:
    org = _org(organization_id)
    fetched_at = svc.now_iso()
    tb = trial_balance.build(_call(lambda: svc.trial_balance_accounts(org)))
    return {"organization_id": org, "fetched_at": fetched_at, "as_at": "time of reading",
            "status": tb.status, "sign": tb.sign, "parents": tb.parents,
            "debit": tb.debit, "credit": tb.credit, "difference": tb.difference,
            "accounts_read": tb.accounts_read, "zero_balance": tb.zero_balance,
            "unknown_types": tb.unknown_types, "unreadable": tb.unreadable, "readings": tb.readings,
            "rows": [asdict(r) for r in tb.rows], "amounts_in": "paise"}


# ---- invitations ---------------------------------------------------------------------------

class InviteBody(BaseModel):
    client_id: str
    client_name: str


@router.get("/invites")
def list_invites(svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)) -> dict:
    return {"invites": _call(svc.invites)}


@router.post("/invites")
def create_invite(request: Request, body: InviteBody, svc: ZohoBooksService = Depends(configured),
                  user: User = Depends(current_user)) -> dict:
    invite, token = _call(lambda: svc.create_invite(body.client_id, body.client_name, user.name))
    # The token rides in the query string, which the access log drops. It is shown once and stored only as a hash.
    url = f"{str(request.base_url).rstrip('/')}{PREFIX}/invite?token={token}"
    return {"invite": invite.public() | {"state": "open"}, "url": url}


@router.post("/invites/{invite_id}/cancel")
def cancel_invite(invite_id: str, svc: ZohoBooksService = Depends(configured), user: User = Depends(current_user)) -> dict:
    _call(lambda: svc.cancel_invite(invite_id))
    return {"cancelled": True}


@router.get("/invite", dependencies=[Depends(development_only)])
def invite_page(request: Request, svc: ZohoBooksService = Depends(configured)):
    token = request.query_params.get("token")
    try:
        invite = svc.usable_invite(token)
    except Invalid as e:
        return _page("This link cannot be used", [str(e)], 400)
    firm = svc.settings.firm_name
    return _page(f"Connect Zoho Books for {invite.client_name}", [
        f"{firm} asks for read-only access to your Zoho Books, to prepare their work for {invite.client_name}.",
        "You will sign in at Zoho, not here, and Zoho will ask you to approve. The firm can read your accounts "
        "and balances but cannot change anything. You can withdraw access at any time in your Zoho account.",
    ], action=("Sign in with Zoho", f"{PREFIX}/invite/start?token={token}"))


@router.get("/invite/start", dependencies=[Depends(development_only)])
def invite_start(request: Request, svc: ZohoBooksService = Depends(configured)):
    try:
        invite = svc.usable_invite(request.query_params.get("token"))
    except Invalid as e:
        return _page("This link cannot be used", [str(e)], 400)
    state = svc.states.issue("invite", invite.id)
    return RedirectResponse(oauth.authorize_url(svc.default_dc(), svc.cfg, state), status_code=302,
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
