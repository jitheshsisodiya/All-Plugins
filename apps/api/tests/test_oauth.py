from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from firmos_api.integrations.zoho_books import dc, oauth

from .fake_zoho import CLIENT_ID, CLIENT_SECRET, GOOD_CODE, REDIRECT, FakeZoho

CFG = oauth.ClientConfig(CLIENT_ID, CLIENT_SECRET, REDIRECT)


def test_authorize_url_asks_for_read_only_scopes_and_offline_access():
    url = oauth.authorize_url(dc.by_code("in"), CFG, "abc")
    parts = urlsplit(url)
    q = {k: v[0] for k, v in parse_qs(parts.query).items()}
    assert parts.netloc == "accounts.zoho.in" and parts.path == "/oauth/v2/auth"
    assert q["scope"] == "ZohoBooks.settings.READ,ZohoBooks.accountants.READ"
    assert all(s.endswith(".READ") for s in q["scope"].split(","))
    assert q["access_type"] == "offline" and q["state"] == "abc" and q["response_type"] == "code"
    assert CLIENT_SECRET not in url


def test_state_is_single_use_bound_to_user_and_expires():
    t = [1000.0]
    store = oauth.StateStore(lambda: t[0])
    s = store.issue("u1")
    with pytest.raises(oauth.OAuthError, match="someone else"):
        store.consume(s, "u2")
    s = store.issue("u1")
    assert store.consume(s, "u1").owner == "u1"
    with pytest.raises(oauth.OAuthError, match="already used"):
        store.consume(s, "u1")
    s = store.issue("u1")
    t[0] += oauth.STATE_TTL_SECONDS + 1
    with pytest.raises(oauth.OAuthError, match="expired"):
        store.consume(s, "u1")
    with pytest.raises(oauth.OAuthError):
        store.consume(None, "u1")


def test_invitation_state_carries_the_invitation():
    store = oauth.StateStore(lambda: 1000.0)
    s = store.issue("invite", "abc123")
    assert store.consume(s, None).invite_id == "abc123"


@pytest.mark.parametrize("server", [
    "https://accounts.zoho.in.evil.example", "http://accounts.zoho.in", "https://evil.example",
    "https://accounts.zoho.in/path", "https://user@accounts.zoho.in", "https://accounts.zoho.in:8443",
])
def test_callback_accounts_server_must_be_on_the_list(server):
    with pytest.raises(dc.UnknownDataCentre):
        dc.by_accounts_server(server)


def test_known_accounts_servers():
    assert dc.by_accounts_server("https://accounts.zoho.in").code == "in"
    assert dc.by_accounts_server("https://accounts.zoho.com/").code == "com"


def test_exchange_sends_secret_in_body_and_checks_api_domain():
    fake = FakeZoho()
    http = httpx.Client(transport=fake.transport())
    conn = oauth.exchange_code(http, CFG, GOOD_CODE, "https://accounts.zoho.in", "Dev", lambda: 100.0)
    assert conn.data_centre == "in" and conn.access_expires_at == 3700.0
    req = fake.requests[-1]
    assert CLIENT_SECRET not in str(req.url) and GOOD_CODE not in str(req.url)
    assert CLIENT_SECRET in req.content.decode()
    assert "refresh-token-value" not in repr(conn)


def test_exchange_refuses_mismatched_api_domain():
    def handler(request):
        return httpx.Response(200, json={"access_token": "a", "refresh_token": "r",
                                         "api_domain": "https://www.zohoapis.evil.example", "expires_in": 3600})
    http = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(dc.UnknownDataCentre):
        oauth.exchange_code(http, CFG, "c", "https://accounts.zoho.in", "Dev")


def test_exchange_error_does_not_echo_the_code():
    fake = FakeZoho()
    http = httpx.Client(transport=fake.transport())
    with pytest.raises(oauth.OAuthError) as e:
        oauth.exchange_code(http, CFG, "1000.wrong-code-xyz", "https://accounts.zoho.in", "Dev")
    assert "wrong-code-xyz" not in str(e.value)


def test_revoke_puts_token_in_body():
    fake = FakeZoho()
    http = httpx.Client(transport=fake.transport())
    conn = oauth.exchange_code(http, CFG, GOOD_CODE, "https://accounts.zoho.in", "Dev")
    assert oauth.revoke(http, dc.by_code("in"), conn) is True
    assert "refresh-token-value" not in str(fake.requests[-1].url)
    assert fake.revoked == [conn.refresh_token]
