import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from firmos_api.app import create_app
from firmos_api.settings import load_settings

from .fake_zoho import CLIENT_ID, CLIENT_SECRET, NATURAL, REDIRECT, FakeZoho


class Clock:
    def __init__(self):
        self.t = 1_800_000_000.0

    def __call__(self):
        return self.t


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def key():
    return Fernet.generate_key().decode()


@pytest.fixture
def env(tmp_path, key):
    return {"FIRMOS_ENV": "development", "ZOHO_CLIENT_ID": CLIENT_ID, "ZOHO_CLIENT_SECRET": CLIENT_SECRET,
            "ZOHO_REDIRECT_URI": REDIRECT, "ZOHO_DATA_CENTRE": "in", "FIRMOS_TOKEN_KEY": key,
            "FIRMOS_DATA_DIR": str(tmp_path / "data")}


@pytest.fixture
def zoho():
    return FakeZoho(accounts=list(NATURAL))


@pytest.fixture
def make_client(env, zoho, clock, tmp_path):
    def make(**overrides):
        settings = load_settings({**env, **overrides}, dotenv=tmp_path / "no.env")
        return TestClient(create_app(settings, transport=zoho.transport(), clock=clock), follow_redirects=False)
    return make


@pytest.fixture
def client(make_client):
    return make_client()


def connect(client, code="1000.goodcode"):
    """Run a firm user's sign-in: /connect, then the callback Zoho would send."""
    from urllib.parse import parse_qs, urlsplit
    res = client.get("/integrations/zoho-books/connect")
    state = parse_qs(urlsplit(res.headers["location"]).query)["state"][0]
    return client.get("/integrations/zoho-books/callback", params={
        "code": code, "state": state, "location": "in", "accounts-server": "https://accounts.zoho.in"})


def connection_ids(client):
    return [c["id"] for c in client.get("/integrations/zoho-books/status").json()["connections"]]
