"""Mot de passe partagé, mémorisé dans un cookie signé.

- PIANOTRACE_PASSWORD absent : aucune protection (développement local).
- Sinon, toutes les routes /api/* exigent le cookie, sauf /api/health et /api/login|logout.

Le cookie contient une date d'expiration signée HMAC-SHA256 (pas de session côté serveur).
Le frontend appelle l'API via un rewrite Next (même domaine), donc c'est un cookie
« premier parti » classique, accepté par tous les navigateurs.
"""

from __future__ import annotations

import hashlib
import hmac
import time

from fastapi import Request, Response
from fastapi.responses import JSONResponse

from .config import PASSWORD, SECRET, SESSION_DAYS

COOKIE = "pianotrace_session"
OPEN_PATHS = {"/api/health", "/api/login", "/api/logout"}


def enabled() -> bool:
    return PASSWORD is not None


def _sign(payload: str) -> str:
    return hmac.new(SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()


def make_token(now: float | None = None) -> str:
    exp = int((now or time.time()) + SESSION_DAYS * 86400)
    return f"{exp}.{_sign(str(exp))}"


def valid_token(token: str | None) -> bool:
    if not token or "." not in token:
        return False
    exp, sig = token.split(".", 1)
    if not exp.isdigit() or int(exp) < time.time():
        return False
    return hmac.compare_digest(sig, _sign(exp))


def check_password(password: str) -> bool:
    return enabled() and hmac.compare_digest(password.encode(), PASSWORD.encode())  # type: ignore[union-attr]


def authenticated(request: Request) -> bool:
    return not enabled() or valid_token(request.cookies.get(COOKIE))


def set_cookie(request: Request, response: Response) -> None:
    secure = request.url.scheme == "https" or "https" in request.headers.get("x-forwarded-proto", "")
    response.set_cookie(
        COOKIE,
        make_token(),
        max_age=SESSION_DAYS * 86400,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


async def middleware(request: Request, call_next):
    path = request.url.path
    if (
        enabled()
        and request.method != "OPTIONS"
        and path.startswith("/api/")
        and path not in OPEN_PATHS
        and not authenticated(request)
    ):
        return JSONResponse({"detail": "Mot de passe requis."}, status_code=401)
    return await call_next(request)
