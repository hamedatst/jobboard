#!/usr/bin/env bash
# Verifies behaviour during and after a temporary PostgreSQL outage (SRS "Health
# endpoint and recovery", NFR-02):
#   1. database up: health 200; an employer, a candidate, a job and an application are created;
#   2. `db` stopped: health 503, and login, search, the candidate's applications and a new
#      registration fail with 503 and a generic message (no database details);
#   3. `db` started again: health 200 without restarting the backend, the existing accounts
#      log in, the job and application are unchanged, the registration refused during the
#      outage was not stored, and new writes succeed.
#
# Requires a running stack (docker compose up -d --build --wait). The script stops
# and restarts only the `db` service; data in the `postgres-data` volume is kept.
# Each run creates three accounts (recovery-<timestamp>-<n>@example.com), one job
# (closed at the end) and one application. Run it from the repository root.
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8000}"
HEALTH_URL="$BACKEND_URL/api/health"
api="$BACKEND_URL/api"

# shellcheck source=lib/http.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/http.sh"

run_id="$(date +%s)-$$"
password="recovery-check-password"
employer_email="recovery-$run_id-1@example.com"
candidate_email="recovery-$run_id-2@example.com"
outage_email="recovery-$run_id-3@example.com"
job_title="Recovery Check $run_id"
job_json="{\"title\":\"$job_title\",\"company_name\":\"Recovery Check Ltd\",\"description\":\"A job posting created by the database recovery check.\",\"location\":\"Berlin, Germany\",\"work_mode\":\"Remote\",\"employment_type\":\"Full-time\"}"
application_json='{"cover_letter":"I am applying through the database recovery check of JobBoard."}'
unavailable='"detail":"The service is temporarily unavailable. Please try again shortly."'

# register_and_log_in EMAIL ROLE -> prints the access token
register_and_log_in() {
  request POST "$api/auth/register" "{\"email\":\"$1\",\"password\":\"$password\",\"role\":\"$2\"}"
  verify "$2 account is registered (201)" 201 "\"email\":\"$1\""
  request POST "$api/auth/login" "{\"email\":\"$1\",\"password\":\"$password\"}"
  verify "$2 logs in (200)" 200 '"access_token":"'
}

# verify_unavailable DESCRIPTION: 503 with the generic message and no database details
verify_unavailable() {
  verify "$1" 503 "$unavailable" 'psycopg'
  if [[ "$body" == *OperationalError* || "$body" == *"$password"* || "$body" == *5432* ]]; then
    printf 'FAIL  %s (response exposes internal details)\n' "$1"
    failures=$((failures + 1))
  fi
}

echo "--- 1/3 Database running"
if ! wait_for_health "$HEALTH_URL" 200 60; then
  finish
fi
register_and_log_in "$employer_email" Employer
employer_token="$(access_token_from_body)"
register_and_log_in "$candidate_email" Candidate
candidate_token="$(access_token_from_body)"
request POST "$api/jobs" "$job_json" "$employer_token"
verify "Employer publishes a job (201)" 201 '"status":"Published"'
job_id="$(id_from_body)"
request POST "$api/jobs/$job_id/applications" "$application_json" "$candidate_token"
verify "Candidate applies for the job (201)" 201 '"status":"Submitted"'
application_id="$(id_from_body)"

echo "--- 2/3 Stopping the db service"
docker compose stop db
wait_for_health "$HEALTH_URL" 503 30 || true
request GET "$HEALTH_URL"
verify "Health reports the database as unavailable (503)" 503 '"database":"unavailable"'
request POST "$api/auth/login" "{\"email\":\"$candidate_email\",\"password\":\"$password\"}"
verify_unavailable "Login fails with 503 during the outage"
request GET "$api/jobs?q=recovery"
verify_unavailable "Job search fails with 503 during the outage"
request GET "$api/me/applications" "" "$candidate_token"
verify_unavailable "The candidate's applications fail with 503 during the outage"
request POST "$api/auth/register" \
  "{\"email\":\"$outage_email\",\"password\":\"$password\",\"role\":\"Candidate\"}"
verify_unavailable "Registration fails with 503 during the outage"

echo "--- 3/3 Starting the db service again"
docker compose start db
wait_for_health "$HEALTH_URL" 200 90 || true
request GET "$HEALTH_URL"
verify "Health recovered without restarting the backend (200)" 200 '"database":"ok"'
request POST "$api/auth/login" "{\"email\":\"$candidate_email\",\"password\":\"$password\"}"
verify "The existing candidate logs in again (200)" 200 '"access_token":"'
candidate_token="$(access_token_from_body)"
request GET "$api/jobs/$job_id"
verify "The job created before the outage is unchanged (200)" 200 "\"title\":\"$job_title\""
request GET "$api/me/applications?job_id=$job_id" "" "$candidate_token"
verify "The application created before the outage is kept (200)" 200 "\"id\":$application_id,"
request POST "$api/auth/login" "{\"email\":\"$outage_email\",\"password\":\"$password\"}"
verify "The registration refused during the outage was not stored (401)" 401 '"detail"'
request POST "$api/auth/register" \
  "{\"email\":\"$outage_email\",\"password\":\"$password\",\"role\":\"Candidate\"}"
verify "New registrations succeed after recovery (201)" 201 "\"email\":\"$outage_email\""
request PATCH "$api/applications/$application_id/status" '{"status":"Reviewed"}' "$employer_token"
verify "The employer updates the application after recovery (200)" 200 '"status":"Reviewed"'
request PATCH "$api/jobs/$job_id" '{"status":"Closed"}' "$employer_token"
verify "The employer closes the check's job (200)" 200 '"status":"Closed"'

finish
