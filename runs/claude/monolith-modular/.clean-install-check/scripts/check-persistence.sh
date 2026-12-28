#!/usr/bin/env bash
# Verifies that users, jobs and applications survive (SRS NFR-02, evaluation scenario
# "The application remains available after restarting the backend"):
#   1. data is created: an employer, a candidate, a job and an application marked Reviewed;
#   2. `docker compose restart backend`: the data is still there;
#   3. `docker compose down` + `docker compose up -d --wait` (containers recreated, the
#      `postgres-data` volume kept): the data is still there.
# After each restart both users log in again with their passwords (tokens are not
# required to survive restarts) and every record is read back through the API.
#
# Requires a running stack (docker compose up -d --build --wait); the stack is running
# again when the script ends. Never use `docker compose down -v` here: it deletes the
# volume. Each run creates two accounts (persistence-<timestamp>-<n>@example.com) and
# one job (closed at the end). Run it from the repository root.
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8000}"
HEALTH_URL="$BACKEND_URL/api/health"
api="$BACKEND_URL/api"

# shellcheck source=lib/http.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/http.sh"

run_id="$(date +%s)-$$"
password="persistence-check-password"
employer_email="persistence-$run_id-1@example.com"
candidate_email="persistence-$run_id-2@example.com"
job_title="Persistence Check $run_id"
job_json="{\"title\":\"$job_title\",\"company_name\":\"Persistence Check Ltd\",\"description\":\"A job posting created by the persistence check.\",\"location\":\"Hamburg, Germany\",\"work_mode\":\"Hybrid\",\"employment_type\":\"Part-time\"}"
cover_letter="I am applying through the persistence check of JobBoard."

# log_in EMAIL ROLE -> the token is read with access_token_from_body
log_in() {
  request POST "$api/auth/login" "{\"email\":\"$1\",\"password\":\"$password\"}"
  verify "$2 logs in with the stored password (200)" 200 '"access_token":"'
}

# verify_stored_data STAGE: every record created in step 1 is returned unchanged.
verify_stored_data() {
  local stage="$1" employer_token candidate_token
  log_in "$employer_email" Employer
  employer_token="$(access_token_from_body)"
  log_in "$candidate_email" Candidate
  candidate_token="$(access_token_from_body)"

  request GET "$api/auth/me" "" "$candidate_token"
  verify "$stage: the candidate account is kept" 200 "\"role\":\"Candidate\""
  request GET "$api/jobs/$job_id"
  verify "$stage: the job is kept and still public" 200 "\"title\":\"$job_title\""
  request GET "$api/jobs?q=persistence%20check%20$run_id"
  verify "$stage: the job is found by search" 200 '"total":1'
  request GET "$api/employer/jobs" "" "$employer_token"
  verify "$stage: the employer's job list contains the job" 200 "\"id\":$job_id,"
  request GET "$api/me/applications?job_id=$job_id" "" "$candidate_token"
  verify "$stage: the application and its status are kept" 200 '"status":"Reviewed"'
  verify "$stage: the cover letter is kept" 200 "\"cover_letter\":\"$cover_letter\""
  request GET "$api/jobs/$job_id/applications" "" "$employer_token"
  verify "$stage: the employer still sees the applicant" 200 "\"candidate_email\":\"$candidate_email\""
}

echo "--- 1/3 Creating data"
if ! wait_for_health "$HEALTH_URL" 200 60; then
  finish
fi
for account in "$employer_email Employer" "$candidate_email Candidate"; do
  read -r email role <<<"$account"
  request POST "$api/auth/register" \
    "{\"email\":\"$email\",\"password\":\"$password\",\"role\":\"$role\"}"
  verify "$role account is registered (201)" 201 "\"email\":\"$email\""
done
log_in "$employer_email" Employer
employer_token="$(access_token_from_body)"
log_in "$candidate_email" Candidate
candidate_token="$(access_token_from_body)"
request POST "$api/jobs" "$job_json" "$employer_token"
verify "Employer publishes a job (201)" 201 '"status":"Published"'
job_id="$(id_from_body)"
request POST "$api/jobs/$job_id/applications" "{\"cover_letter\":\"$cover_letter\"}" \
  "$candidate_token"
verify "Candidate applies for the job (201)" 201 '"status":"Submitted"'
application_id="$(id_from_body)"
request PATCH "$api/applications/$application_id/status" '{"status":"Reviewed"}' \
  "$employer_token"
verify "Employer marks the application as Reviewed (200)" 200 '"status":"Reviewed"'

echo "--- 2/3 Restarting the backend"
docker compose restart backend
if wait_for_health "$HEALTH_URL" 200 120; then
  verify_stored_data "After a backend restart"
fi

echo "--- 3/3 Recreating all containers (the database volume is kept)"
docker compose down
docker compose up -d --wait
if wait_for_health "$HEALTH_URL" 200 120; then
  verify_stored_data "After recreating the containers"
fi

log_in "$employer_email" Employer
request PATCH "$api/jobs/$job_id" '{"status":"Closed"}' "$(access_token_from_body)"
verify "The employer closes the check's job (200)" 200 '"status":"Closed"'

finish
