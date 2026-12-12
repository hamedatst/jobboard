#!/bin/sh
# Container entry point: apply database migrations, then serve the API.
# Migrations are idempotent, so this is safe on every start. Retries cover the short
# window in which PostgreSQL reports healthy but is still finishing initialisation.
set -eu

# As PID 1 the shell ignores SIGTERM unless it handles it; stop promptly on `docker stop`
# while still retrying (uvicorn replaces the shell below and handles signals itself).
trap 'exit 143' TERM INT

max_attempts=30
retry_delay_seconds=2
attempt=1

until alembic upgrade head; do
  if [ "$attempt" -ge "$max_attempts" ]; then
    echo "Database migrations failed after ${attempt} attempts; giving up." >&2
    exit 1
  fi
  echo "Migrations not applied (attempt ${attempt}/${max_attempts}); retrying in ${retry_delay_seconds}s." >&2
  attempt=$((attempt + 1))
  sleep "$retry_delay_seconds"
done

exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8000
