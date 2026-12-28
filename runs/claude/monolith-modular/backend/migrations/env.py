"""Alembic migration environment.

Uses the application settings and engine factory, so migrations connect to the
same PostgreSQL database as the backend without duplicating configuration.
A caller may also pass an open connection in ``config.attributes["connection"]``
(used by the test suite).
"""

from importlib import import_module
from logging.config import fileConfig

from alembic import context
from sqlalchemy import Connection

from shared.config import get_database_settings
from shared.database import Base, create_database_engine

# Persistence models of every module. Importing them registers their tables on
# the shared metadata, which `alembic revision --autogenerate` compares against
# the database. This is the only place outside a module that refers to them.
MODULE_MODELS = ("identity.models", "jobs.models", "applications.models")

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)

for model_module in MODULE_MODELS:
    import_module(model_module)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Emit SQL to stdout without connecting to the database (``--sql``)."""
    context.configure(
        url=get_database_settings().database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_with(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Apply migrations using a live database connection."""
    provided_connection = config.attributes.get("connection")
    if provided_connection is not None:
        run_migrations_with(provided_connection)
        return

    engine = create_database_engine(get_database_settings())
    try:
        with engine.connect() as connection:
            run_migrations_with(connection)
    finally:
        engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
