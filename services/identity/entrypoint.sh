#!/bin/sh
set -eu

if [ "${AUTO_RUN_MIGRATIONS:-true}" = "true" ]; then
  attempt=1
  max_attempts=5
  until alembic upgrade head; do
    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "WARNING: Database migrations failed after ${max_attempts} attempts; starting service so /health can report degraded state." >&2
      break
    fi
    echo "Migration attempt ${attempt}/${max_attempts} failed; retrying in 2s..." >&2
    attempt=$((attempt + 1))
    sleep 2
  done
fi

exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port "${SERVICE_PORT:-8001}"
