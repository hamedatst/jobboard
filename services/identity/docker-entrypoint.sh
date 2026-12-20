#!/bin/sh
# Applies pending database migrations, then starts the service process.
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  attempt=1
  max_attempts="${MIGRATION_MAX_ATTEMPTS:-30}"
  until alembic upgrade head; do
    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "Database migrations failed after ${attempt} attempts; giving up." >&2
      exit 1
    fi
    echo "Database migrations failed (attempt ${attempt}/${max_attempts}); retrying in 2s." >&2
    attempt=$((attempt + 1))
    sleep 2
  done
fi

exec "$@"
