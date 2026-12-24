from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import Engine
from sqlalchemy.exc import DisconnectionError, InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as SQLAlchemyTimeoutError

from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.core.config import IdentitySettings
from app.core.security import PasswordHasher, TokenService
from app.db.session import create_db_engine, create_session_factory
from app.events.broker import BrokerConfig
from app.repositories.health_repository import HealthRepository
from app.repositories.user_repository import UserRepository
from app.services.auth_service import AuthService
from app.services.health_service import HealthService


def create_app(
    settings: IdentitySettings | None = None,
    engine: Engine | None = None,
) -> FastAPI:
    resolved_settings = settings or IdentitySettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db_engine = engine or create_db_engine(resolved_settings)
        owns_engine = engine is None
        session_factory = create_session_factory(db_engine)
        user_repository = UserRepository(session_factory)
        password_hasher = PasswordHasher()
        token_service = TokenService(
            secret=resolved_settings.jwt_secret,
            algorithm=resolved_settings.jwt_algorithm,
            expire_minutes=resolved_settings.jwt_expire_minutes,
        )

        app.state.settings = resolved_settings
        app.state.engine = db_engine
        app.state.session_factory = session_factory
        app.state.broker_config = BrokerConfig(
            broker_url=resolved_settings.broker_url,
            exchange_name=resolved_settings.broker_exchange,
        )
        app.state.health_service = HealthService(
            service_name=resolved_settings.service_name,
            health_repository=HealthRepository(db_engine),
        )
        app.state.token_service = token_service
        app.state.auth_service = AuthService(
            user_repository=user_repository,
            password_hasher=password_hasher,
            token_service=token_service,
        )
        try:
            yield
        finally:
            if owns_engine:
                db_engine.dispose()

    app = FastAPI(
        title="JobBoard Identity Service",
        version="0.1.0",
        lifespan=lifespan,
    )

    def _handle_db_unavailable(request: Request, _exc: Exception) -> JSONResponse:
        if hasattr(request.app.state, "engine"):
            request.app.state.engine.dispose()
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": "Database temporarily unavailable. Please try again shortly."},
        )

    for exc_type in (
        OperationalError,
        InterfaceError,
        DisconnectionError,
        SQLAlchemyTimeoutError,
    ):
        app.add_exception_handler(exc_type, _handle_db_unavailable)

    app.include_router(health_router)
    app.include_router(auth_router)
    return app
