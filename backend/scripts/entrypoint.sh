#!/bin/sh
set -eu

MIGRATION_ATTEMPTS="${DB_MIGRATION_ATTEMPTS:-5}"
MIGRATION_RETRY_DELAY="${DB_MIGRATION_RETRY_DELAY:-1}"

attempt=1
migration_ok=0
while [ "$attempt" -le "$MIGRATION_ATTEMPTS" ]; do
  if alembic upgrade head; then
    migration_ok=1
    break
  fi
  echo "Database migration attempt ${attempt}/${MIGRATION_ATTEMPTS} failed; retrying in ${MIGRATION_RETRY_DELAY}s..." >&2
  attempt=$((attempt + 1))
  sleep "$MIGRATION_RETRY_DELAY"
done

if [ "$migration_ok" -ne 1 ]; then
  echo "Warning: database unavailable during startup migration; starting API so /api/health can report degraded status (HTTP 503)." >&2
fi

exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8000
