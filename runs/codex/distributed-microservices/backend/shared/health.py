from fastapi import FastAPI
from fastapi.responses import JSONResponse
from starlette.types import Lifespan

from shared.database import database_available


def create_service(name: str, *, lifespan: Lifespan[FastAPI] | None = None) -> FastAPI:
    app = FastAPI(title=name, openapi_url=None, lifespan=lifespan)

    @app.get("/internal/health")
    def health() -> JSONResponse:
        available = database_available()
        return JSONResponse(
            {"status": "ok" if available else "unavailable"},
            status_code=200 if available else 503,
            headers={"Cache-Control": "no-store"},
        )

    return app
