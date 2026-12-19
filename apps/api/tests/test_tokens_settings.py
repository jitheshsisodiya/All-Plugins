import pytest
from cryptography.fernet import Fernet

from firmos_api.integrations.zoho_books.tokens import Connection, StoreUnreadable, TokenStore
from firmos_api.settings import load_settings


def conn():
    return Connection("in", "1000.secret-refresh", "1000.secret-access", 1.0, "s", "Dev", "2026-12-19T00:00:00+00:00")


def test_store_is_encrypted_and_private(tmp_path):
    key = Fernet.generate_key().decode()
    path = tmp_path / "d" / "zoho.bin"
    TokenStore(path, key).save(conn())
    raw = path.read_bytes()
    assert b"secret-refresh" not in raw and b"secret-access" not in raw
    assert path.stat().st_mode & 0o077 == 0
    assert TokenStore(path, key).load().refresh_token == "1000.secret-refresh"


def test_wrong_key_is_a_clear_error(tmp_path):
    path = tmp_path / "zoho.bin"
    TokenStore(path, Fernet.generate_key().decode()).save(conn())
    with pytest.raises(StoreUnreadable):
        TokenStore(path, Fernet.generate_key().decode()).load()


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
