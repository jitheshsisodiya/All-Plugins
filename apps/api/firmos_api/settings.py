"""Settings come from environment variables only. Secrets are never written in code or committed.

For local development put them in apps/api/.env (git-ignored) or export them in the shell.
In production they come from Key Vault through the hosting platform.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    env: str
    zoho_client_id: str | None
    zoho_client_secret: str | None
    zoho_redirect_uri: str | None
    zoho_data_centre: str
    token_key: str | None  # Fernet key that encrypts stored Zoho tokens
    data_dir: Path
    web_origin: str | None  # the website allowed to call this server from a browser
    firm_name: str  # shown to clients on the invitation page

    @property
    def zoho_configured(self) -> bool:
        return bool(self.zoho_client_id and self.zoho_client_secret and self.zoho_redirect_uri and self.token_key)

    def missing(self) -> list[str]:
        names = {"ZOHO_CLIENT_ID": self.zoho_client_id, "ZOHO_CLIENT_SECRET": self.zoho_client_secret,
                 "ZOHO_REDIRECT_URI": self.zoho_redirect_uri, "FIRMOS_TOKEN_KEY": self.token_key}
        return [k for k, v in names.items() if not v]


def _load_dotenv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def load_settings(environ: dict[str, str] | None = None, dotenv: Path | None = None) -> Settings:
    env = dict(_load_dotenv(dotenv or Path(__file__).resolve().parent.parent / ".env"))
    env.update(os.environ if environ is None else environ)
    get = lambda k: (env.get(k) or "").strip() or None  # noqa: E731
    return Settings(
        env=get("FIRMOS_ENV") or "development",
        zoho_client_id=get("ZOHO_CLIENT_ID"),
        zoho_client_secret=get("ZOHO_CLIENT_SECRET"),
        zoho_redirect_uri=get("ZOHO_REDIRECT_URI"),
        zoho_data_centre=(get("ZOHO_DATA_CENTRE") or "in").lower(),
        token_key=get("FIRMOS_TOKEN_KEY"),
        data_dir=Path(get("FIRMOS_DATA_DIR") or Path.home() / ".firmos-api"),
        web_origin=get("FIRMOS_WEB_ORIGIN"),
        firm_name=(get("FIRMOS_FIRM_NAME") or "Your accountants")[:120],
    )
