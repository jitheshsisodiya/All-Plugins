"""The Zoho Books connection's rules: several Zoho logins, organisations linked to the firm's
clients, and invitations that let a client sign in to their own Zoho. Routes stay thin on top."""
from __future__ import annotations

import hashlib
import re
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

import httpx

from ...settings import Settings
from . import oauth
from .client import NotConnected, Session, ZohoApiError, ZohoBooks
from .dc import by_code
from .tokens import Connection, Invite, Link, ZohoStore

INVITE_TTL_SECONDS = 7 * 24 * 3600
CLIENT_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
ORG_ID = re.compile(r"^[0-9]{1,30}$")


class NotFound(LookupError):
    pass


class Invalid(ValueError):
    pass


def clean_name(text: str) -> str:
    name = re.sub(r"[\x00-\x1f\x7f]", "", text or "").strip()
    if not 1 <= len(name) <= 200:
        raise Invalid("A client name of 1 to 200 characters is needed.")
    return name


def check_client_id(client_id: str) -> str:
    if not CLIENT_ID.match(client_id or ""):
        raise Invalid("Client id must be letters, digits, hyphens or underscores.")
    return client_id


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass
class OrgListing:
    organisations: list[dict]
    problems: list[dict]


class ZohoBooksService:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None,
                 clock: Callable[[], float] = time.time):
        self.settings, self.clock = settings, clock
        self.http = httpx.Client(transport=transport, follow_redirects=False)
        self.states = oauth.StateStore(clock)
        self.store = (ZohoStore(settings.data_dir / "zoho-books.bin", settings.token_key,
                                legacy=settings.data_dir / "zoho-books-connection.bin")
                      if settings.token_key else None)
        self.cfg = (oauth.ClientConfig(settings.zoho_client_id, settings.zoho_client_secret,
                                       settings.zoho_redirect_uri)
                    if settings.zoho_configured else None)

    # ---- basics ---------------------------------------------------------------------------

    @property
    def configured(self) -> bool:
        return self.cfg is not None and self.store is not None

    def default_dc(self):
        return by_code(self.settings.zoho_data_centre)

    def books(self, connection_id: str) -> ZohoBooks:
        return ZohoBooks(Session(self.http, self.store, self.cfg, connection_id, self.clock))

    def now_iso(self) -> str:
        return datetime.fromtimestamp(self.clock(), timezone.utc).isoformat(timespec="seconds")

    # ---- logins ---------------------------------------------------------------------------

    def add_connection(self, conn: Connection) -> Connection:
        """Store a new login and note which organisations it can see. A login that cannot list
        organisations yet is still kept: the listing is retried when the screen asks."""
        self.store.save_connection(conn)
        try:
            orgs = self.books(conn.id).list_organizations()
        except (ZohoApiError, NotConnected, oauth.OAuthError):
            return conn
        with self.store.change() as doc:
            if conn.id in doc.connections:
                doc.connections[conn.id].organisations = [{"organization_id": o["organization_id"], "name": o["name"]} for o in orgs]
                conn = doc.connections[conn.id]
        return conn

    def disconnect(self, connection_id: str) -> dict:
        conn = self.store.connection(connection_id)
        if conn is None:
            raise NotFound("That Zoho login is not connected.")
        revoked = oauth.revoke(self.http, by_code(conn.data_centre), conn)
        with self.store.change() as doc:
            doc.connections.pop(connection_id, None)
            dropped = [org for org, link in doc.links.items() if link.connection_id == connection_id]
            for org in dropped:
                # Keep the link if another login still sees the organisation.
                other = next((c for c in doc.connections.values()
                              if any(o["organization_id"] == org for o in c.organisations)), None)
                if other:
                    doc.links[org].connection_id = other.id
                else:
                    doc.links.pop(org)
        unlinked = [org for org in dropped if org not in self.store.read().links]
        return {"disconnected": True, "revoked_at_zoho": revoked, "links_removed": len(unlinked),
                "detail": None if revoked else "Removed here, but Zoho did not confirm the revoke: "
                                               "remove the app under Connected Apps in that Zoho account."}

    # ---- organisations and links ----------------------------------------------------------

    def organisations(self) -> OrgListing:
        """Every organisation any login can see, read live from Zoho, with its link if it has one."""
        doc = self.store.read()
        seen: dict[str, dict] = {}
        problems: list[dict] = []
        for conn in doc.connections.values():
            try:
                orgs = self.books(conn.id).list_organizations()
            except (ZohoApiError, NotConnected, oauth.OAuthError) as e:
                problems.append({"connection_id": conn.id, "connected_by": conn.connected_by, "message": str(e)})
                orgs = [{**o, "currency_code": None, "is_default_org": False} for o in conn.organisations]
            else:
                with self.store.change() as d:
                    if conn.id in d.connections:
                        d.connections[conn.id].organisations = [{"organization_id": o["organization_id"], "name": o["name"]} for o in orgs]
            for o in orgs:
                entry = seen.setdefault(o["organization_id"], {
                    "organization_id": o["organization_id"], "name": o["name"],
                    "currency_code": o.get("currency_code"), "connections": [], "link": None,
                    "suggested_client": None})
                entry["connections"].append(conn.id)
                if conn.via == "invite" and conn.invite_client_id and not entry["suggested_client"]:
                    entry["suggested_client"] = {"id": conn.invite_client_id, "name": conn.invite_client_name}
        for org_id, link in self.store.read().links.items():
            if org_id in seen:
                seen[org_id]["link"] = {"client_id": link.client_id, "client_name": link.client_name,
                                        "linked_by": link.linked_by, "linked_at": link.linked_at}
        return OrgListing(sorted(seen.values(), key=lambda o: o["name"].lower()), problems)

    def _connection_for(self, org_id: str, doc=None) -> Connection:
        doc = doc or self.store.read()
        link = doc.links.get(org_id)
        if link and link.connection_id in doc.connections:
            return doc.connections[link.connection_id]
        for conn in doc.connections.values():
            if any(o["organization_id"] == org_id for o in conn.organisations):
                return conn
        raise NotFound("No connected Zoho login can see that organisation.")

    def link(self, org_id: str, client_id: str, client_name: str, user_name: str) -> Link:
        if not ORG_ID.match(org_id):
            raise Invalid("Organisation id must be digits.")
        client_id, client_name = check_client_id(client_id), clean_name(client_name)
        conn = self._connection_for(org_id)
        # Confirm with Zoho, not just the stored list, that this login still sees the organisation.
        live = {o["organization_id"]: o["name"] for o in self.books(conn.id).list_organizations()}
        if org_id not in live:
            raise NotFound("That Zoho login can no longer see the organisation. Ask the client to check access in Zoho.")
        link = Link(org_id, live[org_id], conn.id, client_id, client_name, user_name, self.now_iso())
        with self.store.change() as doc:
            doc.links[org_id] = link
        return link

    def unlink(self, org_id: str) -> bool:
        with self.store.change() as doc:
            return doc.links.pop(org_id, None) is not None

    def client_links(self, client_id: str) -> list[dict]:
        check_client_id(client_id)
        return [{"organization_id": l.organization_id, "organization_name": l.organization_name,
                 "linked_by": l.linked_by, "linked_at": l.linked_at}
                for l in self.store.read().links.values() if l.client_id == client_id]

    def trial_balance_accounts(self, org_id: str) -> list[dict]:
        return self.books(self._connection_for(org_id).id).list_accounts(org_id)

    # ---- invitations ----------------------------------------------------------------------

    def create_invite(self, client_id: str, client_name: str, user_name: str) -> tuple[Invite, str]:
        token = secrets.token_urlsafe(32)
        h = token_hash(token)
        invite = Invite(id=h[:12], token_hash=h, client_id=check_client_id(client_id),
                        client_name=clean_name(client_name), created_by=user_name, created_at=self.now_iso(),
                        expires_at=self.clock() + INVITE_TTL_SECONDS)
        with self.store.change() as doc:
            doc.invites[invite.id] = invite
            # Forget invitations that ended more than 30 days ago.
            cutoff = self.clock() - 30 * 24 * 3600
            for k in [k for k, v in doc.invites.items() if v.expires_at < cutoff]:
                doc.invites.pop(k)
        return invite, token

    def usable_invite(self, token: str | None) -> Invite:
        if not token or len(token) > 200:
            raise Invalid("This invitation link is incomplete.")
        h = token_hash(token)
        invite = self.store.read().invites.get(h[:12])
        if invite is None or not secrets.compare_digest(invite.token_hash, h):
            raise Invalid("This invitation link is not recognised. Ask the firm for a new one.")
        if invite.cancelled:
            raise Invalid("This invitation was cancelled. Ask the firm for a new one.")
        if invite.used_at:
            raise Invalid("This invitation was already used. Ask the firm for a new one.")
        if invite.expires_at <= self.clock():
            raise Invalid("This invitation has expired. Ask the firm for a new one.")
        return invite

    def use_invite(self, invite_id: str) -> Invite:
        with self.store.change() as doc:
            invite = doc.invites.get(invite_id)
            if invite is None or invite.cancelled or invite.used_at or invite.expires_at <= self.clock():
                raise Invalid("This invitation can no longer be used. Ask the firm for a new one.")
            invite.used_at = self.now_iso()
            return invite

    def cancel_invite(self, invite_id: str) -> None:
        with self.store.change() as doc:
            invite = doc.invites.get(invite_id)
            if invite is None:
                raise NotFound("No such invitation.")
            invite.cancelled = True

    def invites(self) -> list[dict]:
        now = self.clock()
        return [i.public() | {"state": "cancelled" if i.cancelled else "used" if i.used_at else
                              "expired" if i.expires_at <= now else "open"}
                for i in sorted(self.store.read().invites.values(), key=lambda i: i.created_at, reverse=True)]
