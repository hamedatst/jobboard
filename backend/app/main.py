from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.data.database import DatabaseUnavailable

app = FastAPI(title="JobBoard", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(health_router, prefix="/api")
app.include_router(auth_router, prefix="/api")


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, error: RequestValidationError):
    # FastAPI's default validation response can echo passwords and raw request bodies.
    return JSONResponse({"detail": "Invalid request data."}, status_code=422)


@app.exception_handler(DatabaseUnavailable)
async def unavailable(request: Request, error: DatabaseUnavailable):
    return JSONResponse({"detail": "Service temporarily unavailable."}, status_code=503)
