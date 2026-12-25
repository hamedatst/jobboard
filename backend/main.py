"""Composition root for the JobBoard modular monolith."""

from fastapi import FastAPI, Response, status

from shared.database import database_available

app = FastAPI(title="JobBoard")


@app.get("/api/health", responses={503: {"description": "Database unavailable"}})
async def health(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    if await database_available():
        return {"status": "ok"}
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "unavailable"}
