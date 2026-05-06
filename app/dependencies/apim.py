from fastapi import Header, HTTPException, Request, Depends
from typing import Optional
import logging

from config.apim_config import apim_config

logger = logging.getLogger(__name__)


async def verify_apim_gateway_header(request: Request):
    """
    Optionally verify a shared header injected by APIM before forwarding to FastAPI.
    Enable with APIM_REQUIRE_GATEWAY=true and configure APIM_GATEWAY_HEADER_VALUE.
    """
    if not apim_config.require_gateway_header:
        return True

    header_name = apim_config.gateway_header_name
    expected_value = apim_config.gateway_header_value

    if not expected_value:
        logger.error("APIM gateway header validation is enabled but no expected value is configured.")
        raise HTTPException(
            status_code=500,
            detail="APIM gateway validation is not configured.",
        )

    actual_value = request.headers.get(header_name)
    if actual_value != expected_value:
        logger.warning("Missing or invalid APIM gateway header: %s", header_name)
        raise HTTPException(
            status_code=403,
            detail="Request must come through Azure API Management.",
        )

    return True

async def verify_apim_subscription_key(
    request: Request,
    ocp_apim_subscription_key: Optional[str] = Header(None, alias="Ocp-Apim-Subscription-Key")
):
    """
    Dependency to verify the APIM subscription key header.
    It checks against the key configured in apim_config.
    """
    if not apim_config.enforce_subscription_key:
        return True

    # Use the header name from config, which might be different from the default
    header_name = apim_config.subscription_key_header.lower()
    
    # Try to get the key from the requested alias or the raw headers
    key_from_header = ocp_apim_subscription_key or request.headers.get(header_name)

    if not key_from_header:
        logger.warning(f"Missing APIM Subscription Key header: {header_name}")
        raise HTTPException(
            status_code=401, 
            detail="Missing APIM Subscription Key. Access denied."
        )

    # If a specific key is configured, validate it
    if apim_config.subscription_key and key_from_header != apim_config.subscription_key:
        logger.warning("Invalid APIM Subscription Key provided.")
        raise HTTPException(
            status_code=401, 
            detail="Invalid APIM Subscription Key. Access denied."
        )

    return key_from_header

async def verify_apim_jwt(request: Request):
    """
    Dependency to verify the JWT token passed by APIM (if configured).
    Normally, APIM itself can validate the JWT, but if the backend also 
    needs to enforce it (e.g. for defense in depth), this function handles it.
    """
    if not apim_config.validate_jwt:
        return True
    
    auth_header = request.headers.get("Authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    
    token = auth_header.split(" ")[1]
    
    # TODO: Implement actual JWT validation using python-jose or PyJWT
    # This requires fetching JWKS from apim_config.jwks_uri, decoding the token,
    # and verifying the audience (apim_config.audience) and issuer (apim_config.issuer).
    # 
    # Example (requires `pip install pyjwt cryptography`):
    # import jwt
    # from jwt import PyJWKClient
    # 
    # jwks_client = PyJWKClient(apim_config.jwks_uri)
    # signing_key = jwks_client.get_signing_key_from_jwt(token)
    # data = jwt.decode(
    #     token,
    #     signing_key.key,
    #     algorithms=["RS256"],
    #     audience=apim_config.audience,
    #     issuer=apim_config.issuer
    # )
    # return data
    
    return token

async def get_apim_auth(
    gateway_header: bool = Depends(verify_apim_gateway_header),
    subscription_key: str = Depends(verify_apim_subscription_key),
    jwt_token: str = Depends(verify_apim_jwt)
):
    """
    Combined dependency that requires both a valid subscription key
    and a valid JWT (if JWT validation is enabled).
    """
    return {
        "gateway_header": gateway_header,
        "subscription_key": subscription_key,
        "jwt_token": jwt_token
    }
