#!/bin/sh
# Applies pending database migrations, then runs the container command
# (the uvicorn server by default). Migrations are retried so that the backend
# also starts cleanly when PostgreSQL becomes ready slightly later.
set -eu

max_attempts="${MIGRATION_MAX_ATTEMPTS:-30}"
retry_delay="${MIGRATION_RETRY_DELAY_SECONDS:-2}"
attempt=1

until alembic upgrade head; do
  if [ "$attempt" -ge "$max_attempts" ]; then
    echo "Database migrations failed after ${attempt} attempts; exiting." >&2
    exit 1
  fi
  echo "Migrations not applied (attempt ${attempt}/${max_attempts}); retrying in ${retry_delay}s." >&2
  attempt=$((attempt + 1))
  sleep "$retry_delay"
done

exec "$@"
