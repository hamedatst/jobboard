#!/usr/bin/env bash
# Verifies health reporting during and after a temporary PostgreSQL outage:
#   database up -> HTTP 200, database stopped -> HTTP 503, database restarted -> HTTP 200.
#
# Requires a running stack (docker compose up -d --build --wait). The script stops
# and restarts only the `db` service; data in the `postgres-data` volume is kept.
# Run it from the repository root.
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8000}"
HEALTH_URL="$BACKEND_URL/api/health"

health_status() {
  curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' "$HEALTH_URL" || true
}

# wait_for_status EXPECTED_STATUS TIMEOUT_SECONDS
wait_for_status() {
  local expected="$1" timeout="$2" status=""
  for ((elapsed = 0; elapsed < timeout; elapsed++)); do
    status="$(health_status)"
    if [[ "$status" == "$expected" ]]; then
      return 0
    fi
    sleep 1
  done
  printf 'FAIL  expected HTTP %s from %s within %ss, last status: %s\n' \
    "$expected" "$HEALTH_URL" "$timeout" "${status:-none}"
  return 1
}

echo "1/3 Database running: expecting HTTP 200"
wait_for_status 200 60
echo "PASS  health is 200"

echo "2/3 Stopping the db service: expecting HTTP 503"
docker compose stop db
wait_for_status 503 30
echo "PASS  health is 503 while PostgreSQL is unavailable"

echo "3/3 Starting the db service again: expecting HTTP 200"
docker compose start db
wait_for_status 200 90
echo "PASS  health recovered to 200 without restarting the backend"
