from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.applications import router as applications_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.jobs import router as jobs_router
from app.data.database import DatabaseUnavailable
from app.services.accounts import Forbidden
from app.services.jobs import JobNotFound

app = FastAPI(title="JobBoard", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(health_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(jobs_router, prefix="/api")
app.include_router(applications_router, prefix="/api")


@app.exception_handler(Forbidden)
async def forbidden(request: Request, error: Forbidden):
    return JSONResponse({"detail": "Insufficient permissions."}, status_code=403)


@app.exception_handler(JobNotFound)
async def missing_job(request: Request, error: JobNotFound):
    return JSONResponse({"detail": "Job not found."}, status_code=404)


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, error: RequestValidationError):
    # FastAPI's default validation response can echo passwords and raw request bodies.
    return JSONResponse({"detail": "Invalid request data."}, status_code=422)


@app.exception_handler(DatabaseUnavailable)
async def unavailable(request: Request, error: DatabaseUnavailable):
    return JSONResponse({"detail": "Service temporarily unavailable."}, status_code=503)
