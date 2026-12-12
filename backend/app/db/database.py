"""Database engines and session management."""

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

# Detect peers that disappear without closing the connection (e.g. a network partition):
# idle connections are probed with TCP keepalives, and unacknowledged writes fail after
# TCP_USER_TIMEOUT_MS. libpq ignores options the operating system does not support.
_TCP_LIVENESS_OPTIONS = {
    "keepalives": 1,
    "keepalives_idle": 30,
    "keepalives_interval": 10,
    "keepalives_count": 3,
    "tcp_user_timeout": 30_000,
}


class Database:
    """Owns the database engines and the session factory for one application instance.

    - ``engine`` is pooled for application queries. ``pool_pre_ping`` discards connections
      that died while PostgreSQL was unavailable, so requests recover automatically.
    - ``probe_engine`` opens a fresh connection for every availability check, so the
      connect timeout bounds the whole check even if PostgreSQL stops responding without
      closing existing connections (for example when its container is paused).
    """

    def __init__(self, url: str, connect_timeout_seconds: int) -> None:
        connect_args = {"connect_timeout": connect_timeout_seconds, **_TCP_LIVENESS_OPTIONS}
        self.engine: Engine = create_engine(url, pool_pre_ping=True, connect_args=connect_args)
        self.probe_engine: Engine = create_engine(
            url,
            poolclass=NullPool,
            connect_args=connect_args,
        )
        self._session_factory = sessionmaker(
            bind=self.engine,
            autoflush=False,
            expire_on_commit=False,
        )

    def session(self) -> Session:
        """Open a new session on the pooled engine; the caller must close it."""
        return self._session_factory()

    def dispose(self) -> None:
        """Close all pooled connections."""
        self.engine.dispose()
        self.probe_engine.dispose()
