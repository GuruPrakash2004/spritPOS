"""Who is using the Analytical Dashboard: the app's own signed-in user (the Bearer token every React screen sends), as the small
User the dashboard, transfer and settings code works with. There is no second sign-in: no one-time link, no cookie."""
from __future__ import annotations

from dataclasses import dataclass, field

from fastapi import Request


@dataclass
class User:
    id: str
    name: str
    roles: set[str] = field(default_factory=set)
    theme: dict = field(default_factory=dict)
    expires: int = 0
    app_user: dict = field(default_factory=dict)   # the app's own user record (for its module rights); empty in tests

    def has_any(self, roles: set[str]) -> bool:
        """True when the user has any of these roles."""
        return bool(self.roles & roles)


def bearer_user(request: Request) -> User | None:
    """The User for the app's signed-in user, or None when there is no valid Bearer token."""
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        return None
    try:
        from fastapi.security import HTTPAuthorizationCredentials
        from ..routers.auth import get_current_user
        app_user = get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=header[7:].strip()))
    except Exception:                                   # noqa: BLE001 - any failure means "not signed in"
        return None
    role = str(app_user.get("role") or "").upper()
    return User(id=str(app_user.get("user") or ""), name=str(app_user.get("name") or app_user.get("user") or ""),
                roles={role} if role else set(), app_user=dict(app_user))
