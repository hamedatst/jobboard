#!/usr/bin/env sh
set -eu

# Run one-off administrative commands (such as `alembic upgrade head`) directly.
if [ "$#" -gt 0 ] && [ "$1" != "uvicorn" ]; then
  exec "$@"
fi

if [ "${RUN_MIGRATIONS_ON_STARTUP:-true}" = "true" ]; then
  echo "Running Alembic database migrations..."
  if ! alembic upgrade head; then
    echo "Warning: database migrations could not complete at startup (database may be unavailable). Starting API server so /api/health reports status." >&2
  fi
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

exec uvicorn app.main:app --host 0.0.0.0 --port "${BACKEND_INTERNAL_PORT:-8000}"
