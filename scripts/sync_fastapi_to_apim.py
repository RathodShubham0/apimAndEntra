"""
Sync all FastAPI APIs into Azure API Management.

This script imports the backend OpenAPI document into APIM, so every route
exposed by FastAPI is created or updated in APIM in one run.

Install:
    pip install azure-mgmt-apimanagement azure-identity

Required environment variables:
    AZURE_SUBSCRIPTION_ID
    AZURE_RESOURCE_GROUP
    APIM_SERVICE_NAME
    FASTAPI_BACKEND_URL

Optional environment variables:
    APIM_API_ID                 default: fastapi-api
    APIM_API_DISPLAY_NAME       default: FastAPI Backend
    APIM_API_PATH               default: api
    APIM_REQUIRE_SUBSCRIPTION   default: true
    APIM_RATE_LIMIT_CALLS       default: 60
    APIM_RATE_LIMIT_PERIOD      default: 60
    APIM_GATEWAY_HEADER_NAME    default: X-APIM-Gateway
    APIM_GATEWAY_HEADER_VALUE   default: empty, header policy skipped
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

from azure.identity import DefaultAzureCredential
from azure.mgmt.apimanagement import ApiManagementClient
from azure.mgmt.apimanagement.models import ApiCreateOrUpdateParameter, PolicyContract


ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / "app"


def required_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def load_fastapi_openapi() -> dict[str, Any]:
    """Import the local FastAPI app and return its generated OpenAPI schema."""
    sys.path.insert(0, str(APP_DIR))

    from main import app  # pylint: disable=import-error,import-outside-toplevel

    schema = app.openapi()

    # APIM receives the backend host in service_url, so keep OpenAPI paths relative.
    schema.pop("servers", None)
    return schema


# def build_policy_xml() -> str:
#     calls = os.getenv("APIM_RATE_LIMIT_CALLS", "60")
#     period = os.getenv("APIM_RATE_LIMIT_PERIOD", "60")
#     header_name = os.getenv("APIM_GATEWAY_HEADER_NAME", "X-APIM-Gateway")
#     header_value = os.getenv("APIM_GATEWAY_HEADER_VALUE", "")

#     gateway_header_policy = ""
#     if header_value:
#         gateway_header_policy = f"""
#     <set-header name="{header_name}" exists-action="override">
#       <value>{header_value}</value>
#     </set-header>"""

#     return f"""
# <policies>
#   <inbound>
#     <base />
#     <rate-limit calls="{calls}" renewal-period="{period}" />{gateway_header_policy}
#   </inbound>
#   <backend>
#     <base />
#   </backend>
#   <outbound>
#     <base />
#   </outbound>
#   <on-error>
#     <base />
#   </on-error>
# </policies>
# """.strip()


def main() -> None:
    AZURE_SUBSCRIPTION_ID="c4123239-df6b-4f11-b1e2-bac992d44e7a"
    AZURE_RESOURCE_GROUP="Lam_Power_box_Dev"
    APIM_SERVICE_NAME="Apim-pb-epg"
    FASTAPI_BACKEND_URL="https://election-dingbat-festive.ngrok-free.dev"

    subscription_id = AZURE_SUBSCRIPTION_ID
    resource_group = AZURE_RESOURCE_GROUP
    service_name = APIM_SERVICE_NAME
    backend_url = FASTAPI_BACKEND_URL.rstrip("/")

    api_id = os.getenv("APIM_API_ID", "lam-fastapi-api")
    api_display_name = os.getenv("APIM_API_DISPLAY_NAME", "FastAPI")
    api_path = os.getenv("APIM_API_PATH", "lam").strip("/")
    require_subscription = env_bool("APIM_REQUIRE_SUBSCRIPTION", True)

    openapi_schema = load_fastapi_openapi()

    credential = DefaultAzureCredential()
    client = ApiManagementClient(
        credential=credential,
        subscription_id=subscription_id,
    )

    api_params = ApiCreateOrUpdateParameter(
        display_name=api_display_name,
        path=api_path,
        protocols=["https"],
        service_url=backend_url,
        subscription_required=require_subscription,
        value=json.dumps(openapi_schema),
        format="openapi+json",
    )

    create_or_update = getattr(client.api, "begin_create_or_update", None)
    if create_or_update is not None:
        poller = create_or_update(
            resource_group_name=resource_group,
            service_name=service_name,
            api_id=api_id,
            parameters=api_params,
        )
        poller.result()
    else:
        client.api.create_or_update(
            resource_group_name=resource_group,
            service_name=service_name,
            api_id=api_id,
            parameters=api_params,
        )

 
    # client.api_policy.create_or_update(
    #     resource_group_name=resource_group,
    #     service_name=service_name,
    #     api_id=api_id,
    #     parameters=PolicyContract(value=policy_xml, format="xml"),
    # )

    print(f"APIM API synced: {api_display_name}")
    print(f"Gateway base URL: https://{service_name}.azure-api.net/{api_path}")
    print(f"Imported operations: {sum(len(methods) for methods in openapi_schema.get('paths', {}).values())}")


if __name__ == "__main__":
    main()
