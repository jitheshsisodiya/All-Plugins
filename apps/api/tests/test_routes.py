import logging
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from .conftest import connect, connection_ids
from .fake_zoho import NATURAL

BASE = "/integrations/zoho-books"
ORG = "60001234567"
SECOND = [{"organization_id": "60007654321", "name": "Second Fictitious LLP", "is_default_org": True, "currency_code": "INR"}]


def link(c, org=ORG, client_id="c1", name="Kaveri Foods Pvt Ltd"):
    return c.put(f"{BASE}/organizations/{org}/link", json={"client_id": client_id, "client_name": name})


def invite(c, client_id="c2", name="Second Client LLP"):
    return c.post(f"{BASE}/invites", json={"client_id": client_id, "client_name": name}).json()


def accept(c, url, code):
    """A client opens the invitation, signs in at Zoho, and Zoho sends them back."""
    token = parse_qs(urlsplit(url).query)["token"][0]
    page = c.get(f"{BASE}/invite", params={"token": token})
    start = c.get(f"{BASE}/invite/start", params={"token": token})
    if start.status_code != 302:
        return page, start
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    return page, c.get(f"{BASE}/callback", params={"code": code, "state": state, "accounts-server": "https://accounts.zoho.in"})


# ---- setup and status ----------------------------------------------------------------------

def test_status_when_not_configured(make_client):
    c = make_client(ZOHO_CLIENT_SECRET="", FIRMOS_TOKEN_KEY="")
    body = c.get(f"{BASE}/status").json()
    assert body["configured"] is False and body["connections"] == []
    assert "ZOHO_CLIENT_SECRET" in body["missing"]
    res = c.get(f"{BASE}/connect")
    assert res.status_code == 503 and "ZOHO_CLIENT_SECRET" in res.json()["detail"]


def test_refuses_outside_development(make_client):
    c = make_client(FIRMOS_ENV="production")
    for path in ("/status", "/connect", "/callback", "/invite?token=x", "/invite/start?token=x"):
        assert c.get(BASE + path).status_code == 501, path


def test_connect_redirects_to_india_sign_in(client):
    res = client.get(f"{BASE}/connect")
    assert res.status_code == 302
    assert res.headers["location"].startswith("https://accounts.zoho.in/oauth/v2/auth?")
    assert res.headers["cache-control"] == "no-store"


# ---- one login, end to end -----------------------------------------------------------------

def test_full_flow_status_organisations_trial_balance(client, zoho):
    res = connect(client)
    assert res.status_code == 200 and "Zoho Books connected" in res.text and "Fictitious Traders" in res.text
    st = client.get(f"{BASE}/status").json()
    assert len(st["connections"]) == 1
    c0 = st["connections"][0]
    assert c0["data_centre"] == "in" and c0["via"] == "staff" and c0["organisations"][0]["organization_id"] == ORG
    assert "token" not in str(c0).lower()
    orgs = client.get(f"{BASE}/organizations").json()
    assert orgs["problems"] == [] and orgs["organizations"][0]["organization_id"] == ORG
    assert orgs["organizations"][0]["link"] is None
    tb = client.get(f"{BASE}/organizations/{ORG}/trial-balance").json()
    assert tb["status"] == "balanced" and tb["debit"] == tb["credit"] == 205250050 and tb["difference"] == 0
    coa = [r for r in zoho.requests if r.url.path == "/books/v3/chartofaccounts"][0]
    assert coa.url.params["showbalance"] == "true" and coa.url.params["organization_id"] == ORG
    assert coa.headers["Authorization"].startswith("Zoho-oauthtoken ")


def test_callback_with_bad_state_or_denied_access(client):
    res = client.get(f"{BASE}/callback", params={"code": "1000.goodcode", "state": "forged", "accounts-server": "https://accounts.zoho.in"})
    assert res.status_code == 400 and "not recognised" in res.text
    assert client.get(f"{BASE}/callback", params={"error": "access_denied"}).status_code == 400
    assert client.get(f"{BASE}/status").json()["connections"] == []


def test_callback_from_unknown_server_is_refused(client):
    state = parse_qs(urlsplit(client.get(f"{BASE}/connect").headers["location"]).query)["state"][0]
    res = client.get(f"{BASE}/callback", params={"code": "1000.goodcode", "state": state, "accounts-server": "https://accounts.evil.example"})
    assert res.status_code == 400 and "not a known Zoho data centre" in res.text


def test_unknown_organisation_is_404(client):
    connect(client)
    assert client.get(f"{BASE}/organizations/60009999999/trial-balance").status_code == 404
    assert client.get(f"{BASE}/organizations/abc/trial-balance").status_code == 422


def test_expired_access_token_is_refreshed_once(client, zoho, clock):
    connect(client)
    clock.t += 3600
    assert client.get(f"{BASE}/organizations").json()["problems"] == []
    assert zoho.issued == 2


def test_rejected_token_retries_after_refresh_then_reports_a_problem(client, zoho):
    connect(client)
    zoho.access.clear()
    assert client.get(f"{BASE}/organizations").json()["problems"] == []
    zoho.reject_all_access = True
    body = client.get(f"{BASE}/organizations").json()
    assert "Connect again" in body["problems"][0]["message"]
    assert body["organizations"][0]["organization_id"] == ORG  # still listed from the last good reading
    res = client.get(f"{BASE}/organizations/{ORG}/trial-balance")
    assert res.status_code == 502 and "Connect again" in res.json()["detail"]


def test_rate_limit_is_429_with_retry_after(client, zoho):
    connect(client)
    zoho.fail_next_with = (429, {"code": 44, "message": "too many"}, {"Retry-After": "30"})
    res = client.get(f"{BASE}/organizations/{ORG}/trial-balance")
    assert res.status_code == 429 and res.headers["retry-after"] == "30"


def test_trial_balance_reads_every_page(client, zoho):
    zoho.page_size = 3
    connect(client)
    tb = client.get(f"{BASE}/organizations/{ORG}/trial-balance").json()
    assert tb["accounts_read"] == len(NATURAL) and tb["status"] == "balanced"
    assert len([r for r in zoho.requests if r.url.path == "/books/v3/chartofaccounts"]) == 4


# ---- several logins ------------------------------------------------------------------------

def test_two_logins_see_their_own_organisations(client, zoho):
    zoho.add_login("1000.second", SECOND)
    connect(client)
    connect(client, "1000.second")
    assert len(connection_ids(client)) == 2
    orgs = client.get(f"{BASE}/organizations").json()["organizations"]
    assert [o["name"] for o in orgs] == ["Fictitious Traders Pvt Ltd", "Second Fictitious LLP"]
    assert client.get(f"{BASE}/organizations/60007654321/trial-balance").json()["status"] == "balanced"


def test_an_organisation_two_logins_see_is_listed_once(client, zoho):
    zoho.add_login("1000.shared", zoho.organizations)
    connect(client)
    connect(client, "1000.shared")
    orgs = client.get(f"{BASE}/organizations").json()["organizations"]
    assert len(orgs) == 1 and len(orgs[0]["connections"]) == 2


def test_disconnect_one_login_needs_confirmation_and_revokes(client, zoho):
    zoho.add_login("1000.second", SECOND)
    connect(client)
    connect(client, "1000.second")
    first, second = connection_ids(client)
    assert client.post(f"{BASE}/connections/{second}/disconnect", json={"confirm": "yes"}).status_code == 400
    body = client.post(f"{BASE}/connections/{second}/disconnect", json={"confirm": "disconnect"}).json()
    assert body["disconnected"] and body["revoked_at_zoho"]
    assert zoho.revoked == ["1000.second-refresh"]
    assert connection_ids(client) == [first]
    assert client.post(f"{BASE}/connections/{second}/disconnect", json={"confirm": "disconnect"}).status_code == 404


# ---- links ---------------------------------------------------------------------------------

def test_link_an_organisation_to_a_client(client):
    connect(client)
    res = link(client)
    assert res.status_code == 200 and res.json()["client_name"] == "Kaveri Foods Pvt Ltd"
    org = client.get(f"{BASE}/organizations").json()["organizations"][0]
    assert org["link"]["client_id"] == "c1" and org["link"]["linked_by"] == "Local developer"
    assert client.get(f"{BASE}/clients/c1/organizations").json()["organizations"][0]["organization_id"] == ORG
    assert client.get(f"{BASE}/clients/c9/organizations").json()["organizations"] == []
    assert client.delete(f"{BASE}/organizations/{ORG}/link").json() == {"unlinked": True}
    assert client.get(f"{BASE}/clients/c1/organizations").json()["organizations"] == []


def test_link_checks_its_input_and_zoho(client, zoho):
    connect(client)
    assert link(client, client_id="../c1").status_code == 422
    assert link(client, name="").status_code == 422
    assert link(client, name="x" * 201).status_code == 422
    assert link(client, org="60009999999").status_code == 404
    zoho.organizations.clear()  # the client removed the firm's access in Zoho
    assert link(client).status_code == 404


def test_disconnecting_a_login_removes_only_links_no_other_login_covers(client, zoho):
    zoho.add_login("1000.shared", zoho.organizations)
    zoho.add_login("1000.second", SECOND)
    connect(client)
    connect(client, "1000.shared")
    connect(client, "1000.second")
    a, b, c = connection_ids(client)
    link(client)
    link(client, org="60007654321", client_id="c2", name="Second Client LLP")
    client.post(f"{BASE}/connections/{a}/disconnect", json={"confirm": "disconnect"})
    assert client.get(f"{BASE}/clients/c1/organizations").json()["organizations"]  # still seen by the shared login
    body = client.post(f"{BASE}/connections/{c}/disconnect", json={"confirm": "disconnect"}).json()
    assert body["links_removed"] == 1
    assert client.get(f"{BASE}/clients/c2/organizations").json()["organizations"] == []


# ---- invitations ---------------------------------------------------------------------------

def test_client_connects_through_an_invitation(client, zoho):
    zoho.add_login("1000.client", SECOND)
    made = invite(client)
    assert made["invite"]["state"] == "open" and "token=" in made["url"]
    page, done = accept(client, made["url"], "1000.client")
    assert "Connect Zoho Books for Second Client LLP" in page.text and "Sign in with Zoho" in page.text
    assert done.status_code == 200 and "Thank you" in done.text and "Second Fictitious LLP" in done.text
    assert "Return to the firm" not in done.text
    conn = client.get(f"{BASE}/status").json()["connections"][0]
    assert conn["via"] == "invite" and conn["invite_client"] == {"id": "c2", "name": "Second Client LLP"}
    assert conn["connected_by"] == "Second Client LLP (invitation)"
    org = client.get(f"{BASE}/organizations").json()["organizations"][0]
    assert org["suggested_client"] == {"id": "c2", "name": "Second Client LLP"} and org["link"] is None  # a person confirms
    assert client.get(f"{BASE}/invites").json()["invites"][0]["state"] == "used"


def test_an_invitation_works_once(client, zoho):
    zoho.add_login("1000.client", SECOND)
    made = invite(client)
    accept(client, made["url"], "1000.client")
    page, start = accept(client, made["url"], "1000.client")
    assert page.status_code == 400 and "already used" in page.text
    assert start.status_code == 400


def test_cancelled_expired_and_forged_invitations_are_refused(client, zoho, clock):
    made = invite(client)
    iid = made["invite"]["id"]
    assert client.post(f"{BASE}/invites/{iid}/cancel").json() == {"cancelled": True}
    page, _ = accept(client, made["url"], "1000.goodcode")
    assert "cancelled" in page.text
    made = invite(client)
    clock.t += 8 * 24 * 3600
    page, _ = accept(client, made["url"], "1000.goodcode")
    assert "expired" in page.text
    assert "not recognised" in client.get(f"{BASE}/invite", params={"token": "made-up"}).text
    assert "incomplete" in client.get(f"{BASE}/invite").text
    assert client.post(f"{BASE}/invites/nope/cancel").status_code == 404


def test_invitation_token_is_stored_only_as_a_hash(client, env):
    made = invite(client)
    token = parse_qs(urlsplit(made["url"]).query)["token"][0]
    assert token not in str(client.get(f"{BASE}/invites").json())
    from cryptography.fernet import Fernet
    raw = Fernet(env["FIRMOS_TOKEN_KEY"].encode()).decrypt((Path(env["FIRMOS_DATA_DIR"]) / "zoho-books.bin").read_bytes())
    assert token.encode() not in raw


def test_invitation_checks_its_input(client):
    assert client.post(f"{BASE}/invites", json={"client_id": "a b", "client_name": "X"}).status_code == 422
    assert client.post(f"{BASE}/invites", json={"client_id": "c1", "client_name": "\x00\x01"}).status_code == 422


# ---- web access and secrets ----------------------------------------------------------------

def test_website_origin_is_allowed_and_others_are_not(make_client):
    c = make_client(FIRMOS_WEB_ORIGIN="https://firm.example")
    pre = {"Origin": "https://firm.example", "Access-Control-Request-Method": "PUT",
           "Access-Control-Request-Headers": "content-type", "Access-Control-Request-Private-Network": "true"}
    res = c.options(f"{BASE}/organizations/{ORG}/link", headers=pre)
    assert res.headers["access-control-allow-origin"] == "https://firm.example"
    assert "PUT" in res.headers["access-control-allow-methods"] and "DELETE" in res.headers["access-control-allow-methods"]
    assert res.headers["access-control-allow-private-network"] == "true"
    assert "access-control-allow-credentials" not in res.headers
    evil = c.options(f"{BASE}/organizations/{ORG}/link", headers={**pre, "Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in evil.headers and "access-control-allow-private-network" not in evil.headers


def test_connected_page_links_back_to_the_website(make_client):
    c = make_client(FIRMOS_WEB_ORIGIN="https://firm.example")
    assert "https://firm.example/#/integrations/zoho-books" in connect(c).text


def test_nothing_secret_reaches_the_logs(client, zoho, caplog):
    caplog.set_level(logging.DEBUG)
    zoho.add_login("1000.client", SECOND)
    connect(client)
    client.get(f"{BASE}/organizations/{ORG}/trial-balance")
    made = invite(client)
    accept(client, made["url"], "1000.client")
    token = parse_qs(urlsplit(made["url"]).query)["token"][0]
    for secret in ("refresh-token-value", "1000.access-", "test-secret-not-real", "goodcode", token):
        assert secret not in caplog.text


def test_store_file_has_no_plain_tokens(client, env):
    connect(client)
    raw = (Path(env["FIRMOS_DATA_DIR"]) / "zoho-books.bin").read_bytes()
    assert b"refresh-token-value" not in raw and b"access-" not in raw


def test_access_log_drops_query_strings():
    import logging as lg
    from firmos_api.app import DropQueryStrings
    rec = lg.LogRecord("uvicorn.access", lg.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                       ("127.0.0.1:1", "GET", "/integrations/zoho-books/invite?token=secret-token", "1.1", 200), None)
    DropQueryStrings().filter(rec)
    assert "secret" not in rec.getMessage() and "/integrations/zoho-books/invite" in rec.getMessage()
