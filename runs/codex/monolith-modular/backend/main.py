"""Composition root for the JobBoard modular monolith."""

import psycopg
from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from applications.api import router as applications_router
from identity.api import router as identity_router
from jobs.api import router as jobs_router
from shared.database import database_available

app = FastAPI(title="JobBoard")
app.include_router(identity_router)
app.include_router(jobs_router)
app.include_router(applications_router)


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc: RequestValidationError):
    # FastAPI's default validation response includes the rejected input.
    return JSONResponse({"detail": "Check the submitted fields."}, status_code=422)


@app.exception_handler(psycopg.OperationalError)
async def database_unavailable(request: Request, exc: psycopg.OperationalError):
    return JSONResponse({"detail": "Service temporarily unavailable."}, status_code=503)


@app.get("/api/health", responses={503: {"description": "Database unavailable"}})
async def health(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    if await database_available():
        return {"status": "ok"}
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "unavailable"}
