from fastapi import FastAPI

from app.api.health import router as health_router

app = FastAPI(
    title="JobBoard",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
    swagger_ui_oauth2_redirect_url=None,
)
app.include_router(health_router, prefix="/api")
