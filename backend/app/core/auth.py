"""Authentication: verifies Supabase Auth access tokens.

Supabase signs user access tokens either with asymmetric signing keys
(ES256/RS256, published at ``<SUPABASE_URL>/auth/v1/.well-known/jwks.json``)
or, on older projects, with a shared HS256 secret. Both are supported; the
algorithm is taken from the token header and must match a configured source,
so an attacker cannot downgrade an asymmetric project to HS256.
"""
from __future__ import annotations

import hashlib
import threading
from dataclasses import dataclass

import jwt
from jwt import PyJWKClient

from app.core.config import get_settings

ASYMMETRIC = {"ES256", "RS256", "EdDSA"}


class AuthError(Exception):
    """Raised when a request carries no usable identity."""


@dataclass(frozen=True)
class Principal:
    user_id: str
    email: str
    name: str


_jwks_lock = threading.Lock()
_jwks_clients: dict[str, PyJWKClient] = {}


def _jwks(url: str) -> PyJWKClient:
    with _jwks_lock:
        client = _jwks_clients.get(url)
        if client is None:
            client = PyJWKClient(url, cache_keys=True, lifespan=600, timeout=5)
            _jwks_clients[url] = client
        return client


def _display_name(claims: dict, email: str) -> str:
    meta = claims.get("user_metadata") or {}
    for key in ("full_name", "name", "display_name"):
        v = meta.get(key)
        if isinstance(v, str) and v.strip():
            return v.strip()[:120]
    return (email.split("@")[0] if email else "user")[:120]


def verify_supabase_token(token: str) -> Principal:
    s = get_settings()
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise AuthError("malformed token") from exc
    alg = header.get("alg")
    options = {"require": ["exp", "sub"]}
    issuer = f"{s.supabase_url}/auth/v1" if s.supabase_url else None
    try:
        if alg in ASYMMETRIC:
            if not s.supabase_url:
                raise AuthError("SUPABASE_URL is not configured")
            key = _jwks(f"{s.supabase_url}/auth/v1/.well-known/jwks.json").get_signing_key_from_jwt(token).key
            claims = jwt.decode(token, key, algorithms=[alg], audience=s.supabase_jwt_audience, issuer=issuer,
                                options=options, leeway=30)
        elif alg == "HS256" and s.supabase_jwt_secret:
            claims = jwt.decode(token, s.supabase_jwt_secret, algorithms=["HS256"],
                                audience=s.supabase_jwt_audience, issuer=issuer, options=options, leeway=30)
        else:
            raise AuthError(f"unsupported token algorithm: {alg}")
    except jwt.PyJWTError as exc:
        raise AuthError(f"invalid token: {type(exc).__name__}") from exc
    if claims.get("role") not in (None, "authenticated"):
        raise AuthError("token is not a signed-in user session")
    email = str(claims.get("email") or "").strip().lower()
    return Principal(user_id=str(claims["sub"])[:64], email=email, name=_display_name(claims, email))


def dev_principal(header_value: str) -> Principal:
    """Local development only: identity from an X-Dev-User header ("name <email>" or "email")."""
    raw = header_value.strip()
    name, email = "", raw
    if "<" in raw and raw.endswith(">"):
        name, email = raw[: raw.index("<")].strip(), raw[raw.index("<") + 1: -1].strip()
    email = email.lower()
    if "@" not in email:
        raise AuthError("X-Dev-User must contain an email address")
    uid = "dev-" + hashlib.sha256(email.encode()).hexdigest()[:24]
    return Principal(user_id=uid, email=email, name=(name or email.split("@")[0])[:120])


def authenticate(authorization: str | None, dev_user: str | None) -> Principal:
    s = get_settings()
    if s.auth_mode.lower() == "dev":
        if dev_user:
            return dev_principal(dev_user)
        if not authorization:
            raise AuthError("sign in required")
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthError("sign in required")
    return verify_supabase_token(authorization.split(" ", 1)[1].strip())
