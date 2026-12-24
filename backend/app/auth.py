import logging
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app.config import get_settings

# Supabase signs user tokens with asymmetric keys. Anything else (HS256 in
# particular) is rejected, so a forged token can't be signed with a public key.
ALLOWED_ALGORITHMS = ["ES256", "RS256"]
# Required JWT audience claim; not a password or credential.
TOKEN_AUDIENCE = "authenticated"  # nosec B105

logger = logging.getLogger(__name__)

# auto_error=False lets us return our own 401 instead of FastAPI's default 403.
bearer_scheme = HTTPBearer(auto_error=False)


class CurrentUser(BaseModel):
    id: str
    email: str | None = None


@lru_cache
def get_jwks_client() -> jwt.PyJWKClient:
    """Fetches and caches Supabase's public signing keys."""
    return jwt.PyJWKClient(get_settings().supabase_jwks_url, timeout=10)


def get_signing_key(token: str):
    """Returns the public key matching the token's `kid` header.

    Kept as its own function so tests can replace it without any network access.
    """
    return get_jwks_client().get_signing_key_from_jwt(token).key


def _unauthorized(message: str) -> HTTPException:
    return HTTPException(
        status_code=401,
        detail=message,
        headers={"WWW-Authenticate": "Bearer"},
    )


# Plain `def` (not async): the first JWKS fetch is a blocking network call,
# and FastAPI runs sync dependencies in a threadpool.
def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Not authenticated")

    settings = get_settings()
    token = credentials.credentials

    try:
        key = get_signing_key(token)
        claims = jwt.decode(
            token,
            key,
            algorithms=ALLOWED_ALGORITHMS,
            audience=TOKEN_AUDIENCE,
            issuer=settings.supabase_issuer,
            options={"require": ["exp", "sub", "aud", "iss"]},
            leeway=10,  # tolerate small clock drift between servers
        )
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Session expired. Please log in again.")
    except jwt.PyJWKClientConnectionError:
        # Our problem, not the user's: we couldn't reach Supabase for the keys.
        raise HTTPException(status_code=503, detail="Authentication service unavailable")
    except jwt.PyJWTError as exc:
        # Never log tokens, claims, or signing key data.
        logger.warning("JWT verification rejected: %s", type(exc).__name__)
        raise _unauthorized("Invalid token")

    return CurrentUser(id=claims["sub"], email=claims.get("email"))


# Use in routes:  user: CurrentUserDep
def get_rate_limited_user(
    user: Annotated[CurrentUser, Depends(get_current_user)],
) -> CurrentUser:
    from app.rate_limit import enforce_user_rate_limit

    enforce_user_rate_limit(user.id)
    return user


CurrentUserDep = Annotated[CurrentUser, Depends(get_rate_limited_user)]