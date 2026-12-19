import pytest
from cryptography.fernet import Fernet

import json

from firmos_api.integrations.zoho_books.tokens import Connection, StoreUnreadable, ZohoStore
from firmos_api.settings import load_settings


def conn():
    return Connection("in", "1000.secret-refresh", "1000.secret-access", 1.0, "s", "Dev", "2026-12-19T00:00:00+00:00")


def test_store_is_encrypted_and_private(tmp_path):
    key = Fernet.generate_key().decode()
    path = tmp_path / "d" / "zoho.bin"
    c = conn()
    ZohoStore(path, key).save_connection(c)
    raw = path.read_bytes()
    assert b"secret-refresh" not in raw and b"secret-access" not in raw
    assert path.stat().st_mode & 0o077 == 0
    assert ZohoStore(path, key).connection(c.id).refresh_token == "1000.secret-refresh"


def test_wrong_key_is_a_clear_error(tmp_path):
    path = tmp_path / "zoho.bin"
    ZohoStore(path, Fernet.generate_key().decode()).save_connection(conn())
    with pytest.raises(StoreUnreadable):
        ZohoStore(path, Fernet.generate_key().decode()).read()


def test_single_connection_file_from_before_is_carried_over(tmp_path):
    key = Fernet.generate_key().decode()
    legacy = tmp_path / "zoho-books-connection.bin"
    old = {"data_centre": "in", "refresh_token": "r", "access_token": "a", "access_expires_at": 1.0,
           "scope": "s", "connected_by": "Dev", "connected_at": "2026-12-19T00:00:00+00:00"}
    legacy.write_bytes(Fernet(key.encode()).encrypt(json.dumps(old).encode()))
    store = ZohoStore(tmp_path / "zoho-books.bin", key, legacy=legacy)
    conns = list(store.read().connections.values())
    assert len(conns) == 1 and conns[0].refresh_token == "r"
    with store.change():
        pass
    assert not legacy.exists() and (tmp_path / "zoho-books.bin").exists()


def test_repr_hides_tokens():
    assert "secret" not in repr(conn())


def test_settings_have_no_secret_defaults(tmp_path):
    s = load_settings({}, dotenv=tmp_path / "none.env")
    assert not s.zoho_configured
    assert s.zoho_client_id is None and s.zoho_client_secret is None and s.token_key is None
    assert set(s.missing()) == {"ZOHO_CLIENT_ID", "ZOHO_CLIENT_SECRET", "ZOHO_REDIRECT_URI", "FIRMOS_TOKEN_KEY"}
    assert s.zoho_data_centre == "in"


def test_dotenv_is_read_and_environment_wins(tmp_path):
    f = tmp_path / ".env"
    f.write_text("# comment\nZOHO_CLIENT_ID=from-file\nZOHO_DATA_CENTRE='com'\n")
    s = load_settings({"ZOHO_CLIENT_ID": "from-env"}, dotenv=f)
    assert s.zoho_client_id == "from-env" and s.zoho_data_centre == "com"
