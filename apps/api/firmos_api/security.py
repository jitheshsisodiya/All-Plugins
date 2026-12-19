"""Who is calling. Staff sign-in (Microsoft Entra ID) is not built yet, so this server refuses to run
anywhere but a developer's own computer, and every request there acts as one local developer.
Client-level permissions plug in here once sign-in exists."""
from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException, Request


@dataclass(frozen=True)
class User:
    id: str
    name: str


LOCAL_DEVELOPER = User(id="local-developer", name="Local developer")


def current_user(request: Request) -> User:
    settings = request.app.state.settings
    if settings.env != "development":
        raise HTTPException(status_code=501, detail="Staff sign-in is not built yet.")
    return LOCAL_DEVELOPER
