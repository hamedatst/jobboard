#!/usr/bin/env bash
# HTTP smoke test for a running JobBoard stack.
#
# Start the stack first:  docker compose up -d --build --wait
# Then run:               scripts/smoke-test.sh
#
# Override the targets with BACKEND_URL / FRONTEND_URL if you changed the ports.
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8000}"
FRONTEND_URL="${FRONTEND_URL:-http://localhost:8080}"

failures=0

# check DESCRIPTION URL EXPECTED_STATUS [EXPECTED_BODY_SUBSTRING]
check() {
  local description="$1" url="$2" expected_status="$3" expected_body="${4:-}"
  local response status body
  # The status code is appended on its own line after the response body.
  response="$(curl --silent --max-time 10 --write-out '\n%{http_code}' "$url" || true)"
  status="${response##*$'\n'}"
  body="${response%$'\n'*}"

  if [[ "$status" == "$expected_status" && "$body" == *"$expected_body"* ]]; then
    printf 'PASS  %s\n' "$description"
  else
    printf 'FAIL  %s (GET %s returned HTTP %s, expected %s)\n' \
      "$description" "$url" "${status:-none}" "$expected_status"
    failures=$((failures + 1))
  fi
}

check "Backend health endpoint reports OK" \
  "$BACKEND_URL/api/health" 200 '"status":"ok"'
check "Frontend serves the application shell" \
  "$FRONTEND_URL/" 200 '<div id="root"></div>'
check "Frontend proxies /api to the backend" \
  "$FRONTEND_URL/api/health" 200 '"database":"ok"'
check "Frontend serves client-side routes (SPA fallback)" \
  "$FRONTEND_URL/a/client/side/route" 200 '<div id="root"></div>'
check "Unknown API routes return 404 through the proxy" \
  "$FRONTEND_URL/api/does-not-exist" 404

if ((failures > 0)); then
  printf '\n%d smoke check(s) failed.\n' "$failures"
  exit 1
fi
printf '\nAll smoke checks passed.\n'
