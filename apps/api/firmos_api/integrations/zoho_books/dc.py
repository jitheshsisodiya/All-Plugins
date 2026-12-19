"""Zoho data centres. Zoho keeps each organisation in one data centre and each has its own
sign-in host and API host. Only hosts on this list are ever contacted, whatever a callback or a
token response says.

Source: the Zoho Books OpenAPI spec names only www.zohoapis.com. The other pairs follow Zoho's
published pattern and have not been tried from this project yet."""
from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urlsplit


@dataclass(frozen=True)
class DataCentre:
    code: str
    accounts_host: str
    api_host: str

    @property
    def accounts_url(self) -> str:
        return f"https://{self.accounts_host}"

    @property
    def api_base(self) -> str:
        return f"https://{self.api_host}/books/v3"


DATA_CENTRES: dict[str, DataCentre] = {dc.code: dc for dc in (
    DataCentre("in", "accounts.zoho.in", "www.zohoapis.in"),
    DataCentre("com", "accounts.zoho.com", "www.zohoapis.com"),
    DataCentre("eu", "accounts.zoho.eu", "www.zohoapis.eu"),
    DataCentre("au", "accounts.zoho.com.au", "www.zohoapis.com.au"),
    DataCentre("jp", "accounts.zoho.jp", "www.zohoapis.jp"),
    DataCentre("ca", "accounts.zohocloud.ca", "www.zohoapis.ca"),
    DataCentre("sa", "accounts.zoho.sa", "www.zohoapis.sa"),
)}


class UnknownDataCentre(ValueError):
    pass


def by_code(code: str) -> DataCentre:
    try:
        return DATA_CENTRES[code.lower()]
    except KeyError:
        raise UnknownDataCentre(f"Unknown Zoho data centre {code!r}") from None


def _host(url: str) -> str | None:
    parts = urlsplit(url.strip())
    if parts.scheme != "https" or parts.username or parts.password or parts.port not in (None, 443):
        return None
    if parts.path not in ("", "/") or parts.query or parts.fragment:
        return None
    return (parts.hostname or "").lower() or None


def by_accounts_server(url: str) -> DataCentre:
    """The callback's accounts-server parameter, checked against the list."""
    host = _host(url)
    for dc in DATA_CENTRES.values():
        if host == dc.accounts_host:
            return dc
    raise UnknownDataCentre("The sign-in server named in the callback is not a known Zoho data centre")


def check_api_domain(url: str, dc: DataCentre) -> None:
    """The token response's api_domain must be the API host of the same data centre."""
    if _host(url) != dc.api_host:
        raise UnknownDataCentre("Zoho returned an API domain that does not match the data centre")
