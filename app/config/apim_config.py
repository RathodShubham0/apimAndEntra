"""
Azure API Management (APIM) Configuration
==========================================
All APIM-related settings are loaded from environment variables so that
no secrets are hard-coded.  Create a `.env` file (or set env vars in your
deployment) with the values below.

Required env vars
-----------------
APIM_BASE_URL          - e.g. https://<your-apim-name>.azure-api.net
APIM_SUBSCRIPTION_KEY  - Primary/secondary key from the APIM portal

Optional env vars
-----------------
APIM_VALIDATE_JWT      - "true" | "false"  (default: false)
APIM_TENANT_ID         - Azure AD tenant id  (needed when APIM_VALIDATE_JWT=true)
APIM_CLIENT_ID         - Azure AD app/client id (needed when APIM_VALIDATE_JWT=true)
APIM_AUDIENCE          - Token audience, defaults to APIM_CLIENT_ID
APIM_REQUIRE_GATEWAY   - "true" | "false"  (default: false)
APIM_GATEWAY_HEADER_NAME
APIM_GATEWAY_HEADER_VALUE
"""

import os
from dataclasses import dataclass, field


@dataclass
class APIMConfig:
    # --- Core APIM settings ---
    base_url: str = field(
        default_factory=lambda: os.getenv("APIM_BASE_URL", "https://your-apim.azure-api.net")
    )
    subscription_key: str = field(
        default_factory=lambda: os.getenv("APIM_SUBSCRIPTION_KEY", "")
    )
    # Header name APIM expects (can be overridden per APIM policy)
    subscription_key_header: str = field(
        default_factory=lambda: os.getenv("APIM_SUBSCRIPTION_KEY_HEADER", "Ocp-Apim-Subscription-Key")
    )

    # --- JWT / OAuth2 validation ---
    validate_jwt: bool = field(
        default_factory=lambda: os.getenv("APIM_VALIDATE_JWT", "false").lower() == "true"
    )
    tenant_id: str = field(
        default_factory=lambda: os.getenv("APIM_TENANT_ID", "")
    )
    client_id: str = field(
        default_factory=lambda: os.getenv("APIM_CLIENT_ID", "")
    )
    audience: str = field(
        default_factory=lambda: os.getenv(
            "APIM_AUDIENCE",
            os.getenv("APIM_CLIENT_ID", "")
        )
    )

    # --- Runtime flags ---
    # Set to True when deployed behind APIM and routes should reject direct traffic
    require_gateway_header: bool = field(
        default_factory=lambda: os.getenv("APIM_REQUIRE_GATEWAY", "false").lower() == "true"
    )
    gateway_header_name: str = field(
        default_factory=lambda: os.getenv("APIM_GATEWAY_HEADER_NAME", "X-APIM-Gateway")
    )
    gateway_header_value: str = field(
        default_factory=lambda: os.getenv("APIM_GATEWAY_HEADER_VALUE", "")
    )

    # Set to False to bypass APIM checks in local development
    enforce_subscription_key: bool = field(
        default_factory=lambda: os.getenv("APIM_ENFORCE_SUBSCRIPTION_KEY", "false").lower() == "true"
    )

    @property
    def jwks_uri(self) -> str:
        """JWKS endpoint for Azure AD tenant."""
        return (
            f"https://login.microsoftonline.com/{self.tenant_id}"
            f"/discovery/v2.0/keys"
        )

    @property
    def issuer(self) -> str:
        return f"https://sts.windows.net/{self.tenant_id}/"


# Singleton instance used across the application
apim_config = APIMConfig()
