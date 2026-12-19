"""A stand-in for Zoho's sign-in and Books servers, answering in the shapes the Books v3 OpenAPI
spec documents. Recorded behaviour, not Zoho itself: it proves our side, not theirs."""
from __future__ import annotations

import json
from urllib.parse import parse_qs

import httpx

CLIENT_ID = "1000.TESTCLIENT"
CLIENT_SECRET = "test-secret-not-real"
REDIRECT = "http://localhost:8000/integrations/zoho-books/callback"
GOOD_CODE = "1000.goodcode"
REFRESH = "1000.refresh-token-value"


class FakeZoho:
    """Each sign-in code stands for one Zoho login, which sees its own organisations."""

    def __init__(self, accounts=None, organizations=None, per_page_override=None):
        self.accounts = accounts or []
        self.organizations = organizations or [
            {"organization_id": "60001234567", "name": "Fictitious Traders Pvt Ltd", "is_default_org": True,
             "currency_code": "INR", "fiscal_year_start_month": "april"}]
        # code -> (refresh token, organisations list); the first login shares self.organizations
        self.logins = {GOOD_CODE: (REFRESH, self.organizations)}
        self.access: dict[str, str] = {}  # access token -> refresh token of its login
        self.issued = 0
        self.requests: list[httpx.Request] = []
        self.fail_next_with: tuple[int, dict, dict] | None = None
        self.reject_all_access = False
        self.revoked = []
        self.page_size = per_page_override

    @property
    def valid_access(self):
        return self.access

    def add_login(self, code, organizations):
        self.logins[code] = (f"{code}-refresh", organizations)

    def _orgs_for(self, refresh):
        return next(orgs for r, orgs in self.logins.values() if r == refresh)

    def _token(self, refresh):
        self.issued += 1
        tok = f"1000.access-{self.issued}"
        self.access[tok] = refresh
        return tok

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        host, path = request.url.host, request.url.path
        if host.startswith("accounts."):
            form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
            if path == "/oauth/v2/token":
                if form.get("client_id") != CLIENT_ID or form.get("client_secret") != CLIENT_SECRET:
                    return httpx.Response(200, json={"error": "invalid_client"})
                if form.get("grant_type") == "authorization_code":
                    login = self.logins.get(form.get("code"))
                    if not login or form.get("redirect_uri") != REDIRECT:
                        return httpx.Response(200, json={"error": "invalid_code"})
                    return httpx.Response(200, json={
                        "access_token": self._token(login[0]), "refresh_token": login[0], "scope":
                        "ZohoBooks.settings.READ ZohoBooks.accountants.READ",
                        "api_domain": f"https://www.zohoapis.{host.split('accounts.zoho.')[-1]}",
                        "token_type": "Bearer", "expires_in": 3600})
                if form.get("grant_type") == "refresh_token":
                    refresh = form.get("refresh_token")
                    if refresh not in [r for r, _ in self.logins.values()] or refresh in self.revoked:
                        return httpx.Response(200, json={"error": "invalid_code"})
                    return httpx.Response(200, json={
                        "access_token": self._token(refresh), "api_domain": "https://www.zohoapis.in",
                        "token_type": "Bearer", "expires_in": 3600})
            if path == "/oauth/v2/token/revoke":
                self.revoked.append(form.get("token"))
                return httpx.Response(200, json={"status": "success"})
            return httpx.Response(404)

        auth = request.headers.get("Authorization", "")
        token = auth.removeprefix("Zoho-oauthtoken ")
        if self.reject_all_access or not auth.startswith("Zoho-oauthtoken ") or token not in self.access:
            return httpx.Response(401, json={"code": 57, "message": "You are not authorized to perform this operation"})
        if self.fail_next_with:
            status, body, headers = self.fail_next_with
            self.fail_next_with = None
            return httpx.Response(status, json=body, headers=headers)
        orgs = self._orgs_for(self.access[token])
        if path == "/books/v3/organizations":
            return httpx.Response(200, json={"code": 0, "message": "success", "organizations": orgs})
        if path == "/books/v3/chartofaccounts":
            if request.url.params.get("organization_id") not in [o["organization_id"] for o in orgs]:
                return httpx.Response(400, json={"code": 6041, "message": "This user is not associated with the CompanyID/CompanyName:."})
            page = int(request.url.params.get("page", "1"))
            size = self.page_size or int(request.url.params.get("per_page", "200"))
            chunk = self.accounts[(page - 1) * size: page * size]
            return httpx.Response(200, json={
                "code": 0, "message": "success", "chartofaccounts": chunk,
                "page_context": {"page": page, "per_page": size, "has_more_page": page * size < len(self.accounts)}})
        return httpx.Response(404, json={"code": 5, "message": "Invalid URL Passed"})

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)


def account(aid, name, typ, balance, code="", parent=False, **extra):
    return {"account_id": aid, "account_name": name, "account_code": code, "account_type": typ,
            "is_active": True, "current_balance": balance, "is_child_present": parent, **extra}


# A small fictitious chart where positive balances sit on each account's natural side.
NATURAL = [
    account("1", "Petty Cash", "cash", 12500.50),
    account("2", "HDFC Current A/c", "bank", 845000),
    account("3", "Sundry Debtors", "accounts_receivable", 310000),
    account("4", "Office Equipment", "fixed_asset", 150000),
    account("5", "Sundry Creditors", "accounts_payable", 210000),
    account("6", "GST Payable", "other_current_liability", 42500.50),
    account("7", "Capital", "equity", 600000),
    account("8", "Sales", "income", 1200000),
    account("9", "Purchases", "cost_of_goods_sold", 640000),
    account("10", "Rent", "expense", 95000),
    account("11", "Suspense", "other_current_asset", 0),
]
