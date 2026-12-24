#!/usr/bin/env bash
# HTTP smoke test for a running JobBoard stack.
#
# Start the stack first:  docker compose up -d --build --wait
# Then run:               scripts/smoke-test.sh
#
# Override the targets with BACKEND_URL / FRONTEND_URL if you changed the ports.
# The account checks create two accounts with unique email addresses
# (smoke-<timestamp>-<n>@example.com) on every run.
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8000}"
FRONTEND_URL="${FRONTEND_URL:-http://localhost:8080}"

failures=0
status=""
body=""
last_request=""

# request METHOD URL [JSON_BODY] [BEARER_TOKEN]
# Sends a request and stores the response in $status and $body.
request() {
  local method="$1" url="$2" data="${3:-}" token="${4:-}"
  local args=(--silent --max-time 10 --request "$method" --write-out '\n%{http_code}')
  if [[ -n "$data" ]]; then
    args+=(--header 'Content-Type: application/json' --data-raw "$data")
  fi
  if [[ -n "$token" ]]; then
    args+=(--header "Authorization: Bearer $token")
  fi
  local response
  # The status code is appended on its own line after the response body.
  response="$(curl "${args[@]}" "$url" || true)"
  status="${response##*$'\n'}"
  body="${response%$'\n'*}"
  last_request="$method $url"
}

# verify DESCRIPTION EXPECTED_STATUS [EXPECTED_BODY_SUBSTRING] [FORBIDDEN_BODY_SUBSTRING]
# Checks the response of the last request.
verify() {
  local description="$1" expected_status="$2" expected_body="${3:-}" forbidden_body="${4:-}"
  local problem=""
  if [[ "$status" != "$expected_status" ]]; then
    problem="returned HTTP ${status:-none}, expected $expected_status"
  elif [[ "$body" != *"$expected_body"* ]]; then
    problem="response does not contain '$expected_body'"
  elif [[ -n "$forbidden_body" && "$body" == *"$forbidden_body"* ]]; then
    problem="response unexpectedly contains '$forbidden_body'"
  fi

  if [[ -z "$problem" ]]; then
    printf 'PASS  %s\n' "$description"
  else
    printf 'FAIL  %s (%s %s)\n' "$description" "$last_request" "$problem"
    failures=$((failures + 1))
  fi
}

# check DESCRIPTION URL EXPECTED_STATUS [EXPECTED_BODY_SUBSTRING]
check() {
  request GET "$2"
  verify "$1" "$3" "${4:-}"
}

# The access token from a login response (compact JSON), or nothing.
access_token_from_body() {
  printf '%s' "$body" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p'
}

# --- Infrastructure (M1) ------------------------------------------------------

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

# --- Accounts and access (M2), through the frontend proxy -----------------------

api="$FRONTEND_URL/api/auth"
run_id="$(date +%s)-$$"
candidate_email="smoke-$run_id-1@example.com"
employer_email="smoke-$run_id-2@example.com"
password="smoke-test-password"
uppercase_email="$(printf '%s' "$candidate_email" | tr '[:lower:]' '[:upper:]')"

request POST "$api/register" \
  "{\"email\":\"$candidate_email\",\"password\":\"$password\",\"role\":\"Candidate\"}"
verify "Registration creates a candidate account (201, no password in response)" \
  201 '"role":"Candidate"' 'password'

request POST "$api/register" \
  "{\"email\":\"$employer_email\",\"password\":\"$password\",\"role\":\"Employer\"}"
verify "Registration creates an employer account (201)" 201 '"role":"Employer"'

request POST "$api/register" \
  "{\"email\":\"$uppercase_email\",\"password\":\"$password\",\"role\":\"Employer\"}"
verify "Registration rejects a duplicate email in another letter case (409)" 409 '"detail"'

request POST "$api/register" \
  "{\"email\":\"smoke-$run_id-3@example.com\",\"password\":\"short\",\"role\":\"Candidate\"}"
verify "Registration rejects a password shorter than 8 characters (422)" 422 '"password"'

request POST "$api/register" \
  "{\"email\":\"smoke-$run_id-4@example.com\",\"password\":\"$password\",\"role\":\"Admin\"}"
verify "Registration rejects an unknown role (422)" 422 '"role"'

request POST "$api/login" "{\"email\":\"$candidate_email\",\"password\":\"wrong-password\"}"
verify "Login rejects a wrong password (401)" 401 '"detail"'

request POST "$api/login" "{\"email\":\"$uppercase_email\",\"password\":\"$password\"}"
verify "Login returns an access token (200, email in any letter case)" \
  200 '"access_token":"' 'password'
token="$(access_token_from_body)"

request GET "$api/me" "" "$token"
verify "Current user is returned for a valid token (200)" 200 "\"email\":\"$candidate_email\""

request GET "$api/me"
verify "Current user requires a token (401)" 401 '"detail"'

request GET "$api/me" "" "${token}x"
verify "Current user rejects a tampered token (401)" 401 '"detail"'

if ((failures > 0)); then
  printf '\n%d smoke check(s) failed.\n' "$failures"
  exit 1
fi
printf '\nAll smoke checks passed.\n'
