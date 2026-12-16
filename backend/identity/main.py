import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Annotated

import psycopg
from fastapi import Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from shared.access import Principal, current_principal, signing_secret
from shared.event_worker import CANDIDATE_QUEUE, event_workers
from shared.health import create_service

from . import accounts, repository
from .events import publish_candidates
from .models import AccessToken, Login, Registration, User


@asynccontextmanager
async def lifespan(app: FastAPI):
    signing_secret()
    while True:
        try:
            await asyncio.to_thread(repository.initialize_schema)
            break
        except psycopg.OperationalError:
            logging.getLogger(__name__).warning("Waiting for the identity database")
            await asyncio.sleep(2)
    async with event_workers((CANDIDATE_QUEUE, publish_candidates)):
        yield


app = create_service("JobBoard identity", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, error: RequestValidationError):
    # FastAPI validation details can contain the submitted password.
    return JSONResponse({"detail": "Invalid account details"}, status_code=422)


@app.exception_handler(accounts.EmailTaken)
async def duplicate_email(request: Request, error: accounts.EmailTaken):
    return JSONResponse({"detail": "Email already registered"}, status_code=409)


@app.exception_handler(accounts.InvalidCredentials)
async def invalid_credentials(request: Request, error: accounts.InvalidCredentials):
    return JSONResponse(
        {"detail": "Invalid credentials"},
        status_code=401,
        headers={"WWW-Authenticate": "Bearer"},
    )


@app.exception_handler(psycopg.OperationalError)
async def unavailable(request: Request, error: psycopg.OperationalError):
    return JSONResponse({"detail": "Service unavailable"}, status_code=503)


@app.post("/api/auth/register", status_code=201)
def register(details: Registration) -> User:
    return accounts.register(details)


@app.post("/api/auth/login")
def login(details: Login, response: Response) -> AccessToken:
    response.headers["Cache-Control"] = "no-store"
    return accounts.login(details)


@app.get("/api/auth/me")
def me(
    principal: Annotated[Principal, Depends(current_principal)], response: Response
) -> User:
    response.headers["Cache-Control"] = "no-store"
    return accounts.current_user(principal.id)
