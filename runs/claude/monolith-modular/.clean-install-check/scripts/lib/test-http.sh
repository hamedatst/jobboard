#!/usr/bin/env bash
# Offline self-test of scripts/lib/http.sh (no running stack needed): `curl` is
# replaced by a stub, so the parsing and reporting of the helpers can be checked.
# Run: scripts/lib/test-http.sh
set -euo pipefail

# shellcheck source=http.sh
source "$(dirname "${BASH_SOURCE[0]}")/http.sh"

stub_response=""
stub_echo=""
# The stub prints $stub_response (body, line break, status), like `curl --write-out`.
# With stub_echo set, the body lists its arguments instead (`request` runs curl in a
# subshell, so they cannot be recorded in a variable).
curl() {
  if [[ -n "$stub_echo" ]]; then
    printf '%s|' "$@"
    printf '\n200'
  else
    printf '%s' "$stub_response"
  fi
}

problems=0
expect() {
  local description="$1" actual="$2" expected="$3"
  if [[ "$actual" == "$expected" ]]; then
    printf 'ok    %s\n' "$description"
  else
    printf 'FAIL  %s: got [%s], expected [%s]\n' "$description" "$actual" "$expected"
    problems=$((problems + 1))
  fi
}

stub_echo=1
request POST http://backend/api/jobs/7/applications '{"cover_letter":"x"}' secret-token
expect "request sends the JSON body and the bearer token" "$body" \
  "--silent|--max-time|10|--request|POST|--write-out|\\n%{http_code}|--header|Content-Type: application/json|--data-raw|{\"cover_letter\":\"x\"}|--header|Authorization: Bearer secret-token|http://backend/api/jobs/7/applications|"
request GET http://backend/api/jobs
expect "a request without body or token sends neither" "$body" \
  "--silent|--max-time|10|--request|GET|--write-out|\\n%{http_code}|http://backend/api/jobs|"
stub_echo=""

stub_response=$'{"id":42,"job_id":7,"status":"Submitted"}\n201'
request POST http://backend/api/jobs/7/applications '{"cover_letter":"x"}' secret-token
expect "request stores the status code" "$status" 201
expect "request stores the body" "$body" '{"id":42,"job_id":7,"status":"Submitted"}'
expect "id_from_body reads the first id" "$(id_from_body)" 42

stub_response=$'{"items":[],\n"total":0}\n200'
request GET http://backend/api/jobs
expect "a body with line breaks is kept" "$body" $'{"items":[],\n"total":0}'
expect "the status follows the last line break" "$status" 200

stub_response=$'{"access_token":"abc.def.ghi","token_type":"bearer","expires_in":3600}\n200'
request POST http://backend/api/auth/login '{}'
expect "access_token_from_body reads the token" "$(access_token_from_body)" abc.def.ghi

stub_response=$'\n000' # curl prints the write-out even when it cannot connect
request GET http://unreachable/api/health
expect "an unreachable server yields status 000" "$status" 000
expect "an unreachable server yields an empty body" "$body" ""

status=200 body='{"status":"ok"}' last_request="GET /x" failures=0
expect "verify passes on a match" "$(verify "matches" 200 '"status":"ok"')" "PASS  matches"
verify "matches" 200 '"status":"ok"' >/dev/null
expect "a passing check is not counted" "$failures" 0
expect "verify fails on another status" "$(verify "status" 201)" \
  "FAIL  status (GET /x returned HTTP 200, expected 201)"
expect "verify fails on a missing body part" "$(verify "body" 200 missing)" \
  "FAIL  body (GET /x response does not contain 'missing')"
expect "verify fails on a forbidden body part" "$(verify "forbidden" 200 '' ok)" \
  "FAIL  forbidden (GET /x response unexpectedly contains 'ok')"
verify "counted" 500 >/dev/null
expect "a failing check is counted" "$failures" 1

if ((problems > 0)); then
  printf '\n%d helper test(s) failed.\n' "$problems"
  exit 1
fi
printf '\nAll helper tests passed.\n'
