"""Firm OS platform server.

Run on your own computer only, bound to localhost, until staff sign-in is built:
    uvicorn firmos_api.app:app --host 127.0.0.1 --port 8000
"""
from __future__ import annotations

import logging
import time
from typing import Callable

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .integrations.zoho_books.service import ZohoBooksService
from .routes import zoho_books
from .settings import Settings, load_settings

# httpx logs every request URL at INFO; keep outgoing requests out of logs.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


class DropQueryStrings(logging.Filter):
    """Uvicorn's access log writes the full path. Zoho's callback carries a sign-in code in its
    query string, so access-log lines keep the path and drop the query."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple) and len(record.args) >= 3 and isinstance(record.args[2], str):
            args = list(record.args)
            args[2] = args[2].split("?", 1)[0]
            record.args = tuple(args)
        return True


logging.getLogger("uvicorn.access").addFilter(DropQueryStrings())


def create_app(settings: Settings | None = None, transport: httpx.BaseTransport | None = None,
               clock: Callable[[], float] = time.time) -> FastAPI:
    settings = settings or load_settings()
    app = FastAPI(title="Firm OS API", version="0.1.0", docs_url="/docs" if settings.env == "development" else None,
                  redoc_url=None, openapi_url="/openapi.json" if settings.env == "development" else None)
    app.state.settings = settings
    app.state.zoho_books = ZohoBooksService(settings, transport, clock)
    if settings.web_origin:
        # The website sends no cookies; it is allowed by its exact origin only.
        app.add_middleware(CORSMiddleware, allow_origins=[settings.web_origin], allow_credentials=False,
                           allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Content-Type"])

        @app.middleware("http")
        async def private_network_access(request, call_next):
            # A public website (https://…github.io) calling a server on this computer: Chrome asks the
            # server to opt in with this header on the preflight. Only for the configured origin.
            response = await call_next(request)
            if (request.method == "OPTIONS" and request.headers.get("origin") == settings.web_origin
                    and request.headers.get("access-control-request-private-network") == "true"):
                response.headers["Access-Control-Allow-Private-Network"] = "true"
            return response
    app.include_router(zoho_books.router)

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    return app


def __getattr__(name: str):  # `uvicorn firmos_api.app:app` builds the app only when asked
    if name == "app":
        return create_app()
    raise AttributeError(name)
