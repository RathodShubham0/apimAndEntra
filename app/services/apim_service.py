"""
Azure APIM - JWT Token Validator
=================================
Validates Bearer tokens issued by Azure AD and forwarded by APIM.
The token is validated against the tenant's JWKS endpoint.

Dependencies (add to requirements.txt):
    python-jose[cryptography]
    httpx
"""

import logging
from functools import lru_cache
from typing import Optional

import httpx
from fastapi import HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config.apim_config import apim_config

logger = logging.getLogger(__name__)

# ── Optional import guard ──────────────────────────────────────────────────────
try:
    from jose import JWTError, jwt

    JOSE_AVAILABLE = True
except ImportError:  # pragma: no cover
    JOSE_AVAILABLE = False
    logger.warning(
        "python-jose is not installed. JWT validation will be skipped. "
        "Run: pip install 'python-jose[cryptography]'"
    )


# ── JWKS cache ────────────────────────────────────────────────────────────────

@lru_cache(maxsize=1)
def _get_jwks() -> dict:
    """Fetch and cache JWKS keys from Azure AD."""
    try:
        response = httpx.get(apim_config.jwks_uri, timeout=10)
        response.raise_for_status()
        return response.json()
    except Exception as exc:
        logger.error("Failed to fetch JWKS from Azure AD: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to fetch JWKS for token validation.",
        )


# ── Core validation ───────────────────────────────────────────────────────────

def validate_azure_token(token: str) -> dict:
    """
    Validate an Azure AD JWT token.

    Returns the decoded token payload (claims) on success.
    Raises HTTPException(401) on failure.
    """
    if not JOSE_AVAILABLE:
        logger.warning("JWT validation skipped – python-jose not installed.")
        return {}

    if not apim_config.tenant_id or not apim_config.client_id:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="APIM JWT validation is enabled but APIM_TENANT_ID / APIM_CLIENT_ID are not configured.",
        )

    jwks = _get_jwks()

    try:
        payload = jwt.decode(
            token,
            jwks,
            algorithms=["RS256"],
            audience=apim_config.audience,
            issuer=apim_config.issuer,
            options={"verify_at_hash": False},
        )
        return payload
    except JWTError as exc:
        logger.warning("JWT validation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        )


# ── FastAPI dependency ────────────────────────────────────────────────────────

bearer_scheme = HTTPBearer(auto_error=False)


async def get_apim_token_claims(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = None,
) -> Optional[dict]:
    """
    FastAPI dependency that optionally validates a Bearer token.

    Usage in a route:
        @router.get("/protected")
        def protected(claims: dict = Depends(get_apim_token_claims)):
            ...
    """
    if not apim_config.validate_jwt:
        return None  # JWT validation disabled – skip

    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return validate_azure_token(credentials.credentials)
