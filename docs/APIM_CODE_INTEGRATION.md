# APIM Code Integration

This project now has two APIM integration layers:

1. `scripts/sync_fastapi_to_apim.py` imports every FastAPI route into Azure API Management from the app's generated OpenAPI schema.
2. `app/dependencies/apim.py` can optionally reject backend requests that did not pass through APIM.

## Install

```powershell
cd C:\Users\Shubham Rathod\projects\lam\python-code\app
pip install -r requirements.txt
```

## Configure Environment

Copy `app\.env.apim.example` values into your environment.

Minimum values for APIM sync:

```powershell
$env:AZURE_SUBSCRIPTION_ID="YOUR_SUBSCRIPTION_ID"
$env:AZURE_RESOURCE_GROUP="YOUR_RESOURCE_GROUP"
$env:APIM_SERVICE_NAME="YOUR_APIM_NAME"
$env:FASTAPI_BACKEND_URL="https://your-fastapi-app.azurewebsites.net"
```

Optional gateway header:

```powershell
$env:APIM_REQUIRE_GATEWAY="true"
$env:APIM_GATEWAY_HEADER_NAME="X-APIM-Gateway"
$env:APIM_GATEWAY_HEADER_VALUE="replace-with-a-long-random-secret"
```

When `APIM_GATEWAY_HEADER_VALUE` is set, the sync script adds this header in APIM policy before forwarding to FastAPI.

## Sync All FastAPI APIs To APIM

Authenticate first:

```powershell
az login
```

Then run:

```powershell
cd C:\Users\Shubham Rathod\projects\lam\python-code
python scripts\sync_fastapi_to_apim.py
```

The script imports the full FastAPI OpenAPI schema, so all available backend routes are created or updated in APIM.

## FastAPI Runtime Behavior

By default, APIM checks are disabled for local development.

FastAPI applies APIM checks to all included backend routers when any of these are enabled:

```text
APIM_REQUIRE_GATEWAY=true
APIM_ENFORCE_SUBSCRIPTION_KEY=true
APIM_VALIDATE_JWT=true
```

Current backend APIs imported from this codebase:

```text
GET    /
POST   /users/
GET    /users/
GET    /users/{user_id}
PUT    /users/{user_id}
DELETE /users/{user_id}
```

`app/routes/items.py` currently has schemas but no route handlers, so there are no item APIs to import yet.
