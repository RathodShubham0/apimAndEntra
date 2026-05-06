from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from routes import users
from routes import items
from dependencies.apim import get_apim_auth
from config.apim_config import apim_config

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

apim_dependencies = []
if (
    apim_config.require_gateway_header
    or apim_config.enforce_subscription_key
    or apim_config.validate_jwt
):
    apim_dependencies.append(Depends(get_apim_auth))

app.include_router(users.router, dependencies=apim_dependencies)

@app.get("/")
def read_root():
    return {"Hello": "World"}
