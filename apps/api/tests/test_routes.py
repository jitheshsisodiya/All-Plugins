import logging

from .conftest import connect
from .fake_zoho import NATURAL

BASE = "/integrations/zoho-books"


def test_status_when_not_configured(make_client):
    c = make_client(ZOHO_CLIENT_SECRET="", FIRMOS_TOKEN_KEY="")
    body = c.get(f"{BASE}/status").json()
    assert body["configured"] is False and body["connected"] is False
    assert "ZOHO_CLIENT_SECRET" in body["missing"]
    res = c.get(f"{BASE}/connect")
    assert res.status_code == 503 and "ZOHO_CLIENT_SECRET" in res.json()["detail"]


def test_refuses_outside_development(make_client):
    c = make_client(FIRMOS_ENV="production")
    assert c.get(f"{BASE}/status").status_code == 501
    assert c.get(f"{BASE}/connect").status_code == 501


def test_connect_redirects_to_india_sign_in(client):
    res = client.get(f"{BASE}/connect")
    assert res.status_code == 302
    assert res.headers["location"].startswith("https://accounts.zoho.in/oauth/v2/auth?")
    assert res.headers["cache-control"] == "no-store"


def test_full_flow_status_organisations_trial_balance(client, zoho):
    res = connect(client)
    assert res.status_code == 200 and "Zoho Books connected" in res.text
    st = client.get(f"{BASE}/status").json()
    assert st["connected"] and st["connection"]["data_centre"] == "in"
    assert "token" not in str(st["connection"]).lower().replace("scope", "")
    orgs = client.get(f"{BASE}/organizations").json()["organizations"]
    assert orgs[0]["organization_id"] == "60001234567"
    tb = client.get(f"{BASE}/organizations/60001234567/trial-balance").json()
    assert tb["status"] == "balanced" and tb["debit"] == tb["credit"] == 205250050 and tb["difference"] == 0
    assert tb["sign"] == "natural-side" and len(tb["rows"]) == 10
    coa = [r for r in zoho.requests if r.url.path == "/books/v3/chartofaccounts"][0]
    assert coa.url.params["showbalance"] == "true" and coa.url.params["organization_id"] == "60001234567"
    assert coa.headers["Authorization"].startswith("Zoho-oauthtoken ")
    assert "access" not in str(coa.url)


def test_callback_with_bad_state_or_denied_access(client):
    res = client.get(f"{BASE}/callback", params={"code": "1000.goodcode", "state": "forged",
                                                  "accounts-server": "https://accounts.zoho.in"})
    assert res.status_code == 400 and "not recognised" in res.text
    assert client.get(f"{BASE}/callback", params={"error": "access_denied"}).status_code == 400
    assert client.get(f"{BASE}/status").json()["connected"] is False


def test_callback_from_unknown_server_is_refused(client):
    from urllib.parse import parse_qs, urlsplit
    state = parse_qs(urlsplit(client.get(f"{BASE}/connect").headers["location"]).query)["state"][0]
    res = client.get(f"{BASE}/callback", params={"code": "1000.goodcode", "state": state,
                                                  "accounts-server": "https://accounts.evil.example"})
    assert res.status_code == 400 and "not a known Zoho data centre" in res.text


def test_not_connected_is_409(client):
    assert client.get(f"{BASE}/organizations").status_code == 409


def test_expired_access_token_is_refreshed_once(client, zoho, clock):
    connect(client)
    clock.t += 3600  # access token now expired
    assert client.get(f"{BASE}/organizations").status_code == 200
    assert zoho.issued == 2


def test_rejected_token_retries_after_refresh_then_gives_up(client, zoho):
    connect(client)
    zoho.valid_access.clear()  # Zoho forgot the token: one refresh, then it works
    assert client.get(f"{BASE}/organizations").status_code == 200
    zoho.reject_all_access = True
    res = client.get(f"{BASE}/organizations")
    assert res.status_code == 502 and "Connect again" in res.json()["detail"]


def test_zoho_error_message_is_passed_on(client):
    connect(client)
    res = client.get(f"{BASE}/organizations/60009999999/trial-balance")
    assert res.status_code == 502 and "not associated" in res.json()["detail"]


def test_rate_limit_is_429_with_retry_after(client, zoho):
    connect(client)
    zoho.fail_next_with = (429, {"code": 44, "message": "too many"}, {"Retry-After": "30"})
    res = client.get(f"{BASE}/organizations")
    assert res.status_code == 429 and res.headers["retry-after"] == "30"


def test_trial_balance_reads_every_page(client, zoho):
    zoho.page_size = 3
    connect(client)
    tb = client.get(f"{BASE}/organizations/60001234567/trial-balance").json()
    assert tb["accounts_read"] == len(NATURAL) and tb["status"] == "balanced"
    assert len([r for r in zoho.requests if r.url.path == "/books/v3/chartofaccounts"]) == 4


def test_organisation_id_must_be_digits(client):
    connect(client)
    assert client.get(f"{BASE}/organizations/abc/trial-balance").status_code == 422


def test_disconnect_needs_confirmation_and_revokes(client, zoho):
    connect(client)
    assert client.post(f"{BASE}/disconnect", json={"confirm": "yes"}).status_code == 400
    assert client.get(f"{BASE}/status").json()["connected"] is True
    body = client.post(f"{BASE}/disconnect", json={"confirm": "disconnect"}).json()
    assert body == {"disconnected": True, "revoked_at_zoho": True, "detail": None}
    assert client.get(f"{BASE}/status").json()["connected"] is False
    assert client.post(f"{BASE}/disconnect", json={"confirm": "disconnect"}).json()["disconnected"] is False


def test_nothing_secret_reaches_the_logs(client, caplog):
    caplog.set_level(logging.DEBUG)
    connect(client)
    client.get(f"{BASE}/organizations/60001234567/trial-balance")
    text = caplog.text
    for secret in ("refresh-token-value", "1000.access-", "test-secret-not-real", "goodcode"):
        assert secret not in text


def test_token_file_has_no_plain_tokens(client, env):
    from pathlib import Path
    connect(client)
    raw = (Path(env["FIRMOS_DATA_DIR"]) / "zoho-books-connection.bin").read_bytes()
    assert b"refresh-token-value" not in raw and b"access-" not in raw


def test_access_log_drops_query_strings():
    import logging as lg
    from firmos_api.app import DropQueryStrings
    rec = lg.LogRecord("uvicorn.access", lg.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                       ("127.0.0.1:1", "GET", "/integrations/zoho-books/callback?code=1000.secret&state=x", "1.1", 200), None)
    DropQueryStrings().filter(rec)
    assert "secret" not in rec.getMessage() and "/integrations/zoho-books/callback" in rec.getMessage()


def test_website_origin_is_allowed_and_others_are_not(make_client):
    c = make_client(FIRMOS_WEB_ORIGIN="https://firm.example")
    pre = {"Origin": "https://firm.example", "Access-Control-Request-Method": "POST",
           "Access-Control-Request-Headers": "content-type", "Access-Control-Request-Private-Network": "true"}
    res = c.options(f"{BASE}/disconnect", headers=pre)
    assert res.headers["access-control-allow-origin"] == "https://firm.example"
    assert res.headers["access-control-allow-private-network"] == "true"
    assert "access-control-allow-credentials" not in res.headers
    evil = c.options(f"{BASE}/disconnect", headers={**pre, "Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in evil.headers
    assert "access-control-allow-private-network" not in evil.headers
    assert "access-control-allow-origin" not in c.get(f"{BASE}/status", headers={"Origin": "https://evil.example"}).headers


def test_connected_page_links_back_to_the_website(make_client):
    c = make_client(FIRMOS_WEB_ORIGIN="https://firm.example")
    res = connect(c)
    assert "https://firm.example/#/integrations/zoho-books" in res.text
