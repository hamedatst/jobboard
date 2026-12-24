#!/usr/bin/env bash
# HTTP smoke test for a running JobBoard stack.
#
# Start the stack first:  docker compose up -d --build --wait
# Then run:               scripts/smoke-test.sh
#
# Override the targets with BACKEND_URL / FRONTEND_URL if you changed the ports.
# Every run creates four accounts with unique email addresses
# (smoke-<timestamp>-<n>@example.com), two job postings (both closed by the
# end) and one application.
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

# The "id" of the resource in the response (the first "id" field), or nothing.
id_from_body() {
  printf '%s' "$body" | sed -n 's/^{"id":\([0-9]*\),.*/\1/p'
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
candidate_token="$token"

# --- Job postings and search (M3), through the frontend proxy -------------------

jobs="$FRONTEND_URL/api/jobs"
other_employer_email="smoke-$run_id-5@example.com"
job_title="Smoke Engineer $run_id"
job_search_text="smoke%20engineer%20$run_id"
job_json="{\"title\":\"$job_title\",\"company_name\":\"Smoke Test Ltd\",\"description\":\"A job posting created by the automated smoke test.\",\"location\":\"Berlin, Germany\",\"work_mode\":\"Remote\",\"employment_type\":\"Full-time\"}"

check "Frontend serves the job search page (SPA route)" "$FRONTEND_URL/jobs" 200 '<div id="root"></div>'

request POST "$api/login" "{\"email\":\"$employer_email\",\"password\":\"$password\"}"
verify "Employer logs in (200)" 200 '"access_token":"'
employer_token="$(access_token_from_body)"

request POST "$api/register" \
  "{\"email\":\"$other_employer_email\",\"password\":\"$password\",\"role\":\"Employer\"}"
request POST "$api/login" "{\"email\":\"$other_employer_email\",\"password\":\"$password\"}"
verify "A second employer logs in (200)" 200 '"access_token":"'
other_employer_token="$(access_token_from_body)"

request POST "$jobs" "$job_json"
verify "Job creation requires authentication (401)" 401 '"detail"'

request POST "$jobs" "$job_json" "$candidate_token"
verify "Candidates cannot create jobs (403)" 403 '"detail"'

request POST "$jobs" "${job_json/"$job_title"/AB}" "$employer_token"
verify "Job creation validates the title length (422)" 422 '"title"'

request POST "$jobs" "$job_json" "$employer_token"
verify "Employer creates a job, published by default (201)" 201 '"status":"Published"'
job_id="$(id_from_body)"

request GET "$jobs?q=$(printf '%s' "$job_search_text" | tr '[:lower:]' '[:upper:]')&location=berlin&work_mode=Remote&employment_type=Full-time"
verify "Search finds the job case-insensitively with all filters (200)" 200 "\"title\":\"$job_title\""

request GET "$jobs?q=$job_search_text&work_mode=On-site"
verify "Search applies every filter (no On-site match)" 200 '"total":0'

request GET "$jobs"
verify "Job list is paginated with 10 jobs per page by default" 200 '"page":1,"page_size":10'

request GET "$jobs?page=0"
verify "Invalid page number is rejected (422)" 422 '"detail"'

request GET "$jobs?page_size=0"
verify "Invalid page size is rejected (422)" 422 '"detail"'

request GET "$jobs/$job_id"
verify "Published job details are public (200)" 200 '"description":"A job posting created'

request PATCH "$jobs/$job_id" '{"status":"Closed"}' "$other_employer_token"
verify "Employers cannot modify other employers' jobs (403)" 403 '"detail"'

request PATCH "$jobs/$job_id" '{"status":"Closed"}' "$candidate_token"
verify "Candidates cannot modify jobs (403)" 403 '"detail"'

request PATCH "$jobs/$job_id" '{"title":"x"}' "$employer_token"
verify "Job updates are validated (422)" 422 '"title"'

request PATCH "$jobs/$job_id" '{"location":"Munich, Germany"}' "$employer_token"
verify "Employer edits their job (200)" 200 '"location":"Munich, Germany"'

request PATCH "$jobs/$job_id" '{"status":"Closed"}' "$employer_token"
verify "Employer closes their job (200)" 200 '"status":"Closed"'

request GET "$jobs?q=$job_search_text"
verify "Closed jobs are excluded from public search" 200 '"total":0'

request GET "$jobs/$job_id"
verify "Closed job details are hidden from the public (404)" 404 '"detail"'

request GET "$FRONTEND_URL/api/employer/jobs" "" "$employer_token"
verify "Employer job list includes closed jobs (200)" 200 "\"title\":\"$job_title\""

request GET "$FRONTEND_URL/api/employer/jobs" "" "$candidate_token"
verify "Candidates have no employer job list (403)" 403 '"detail"'

# --- Applications and review (M4), through the frontend proxy ------------------

second_candidate_email="smoke-$run_id-6@example.com"
app_job_title="Smoke Applications $run_id"
cover_letter="I am applying through the automated smoke test of JobBoard."
application_json="{\"cover_letter\":\"$cover_letter\",\"resume_url\":\"https://example.com/smoke-cv.pdf\"}"

check "Frontend serves the candidate applications page (SPA route)" \
  "$FRONTEND_URL/applications" 200 '<div id="root"></div>'

request POST "$jobs" "${job_json/"$job_title"/$app_job_title}" "$employer_token"
verify "Employer publishes a second job for applications (201)" 201 '"status":"Published"'
app_job_id="$(id_from_body)"
applications="$jobs/$app_job_id/applications"

request POST "$applications" "$application_json"
verify "Applying requires authentication (401)" 401 '"detail"'

request POST "$applications" "$application_json" "$employer_token"
verify "Employers cannot apply for jobs (403)" 403 '"detail"'

request POST "$applications" '{"cover_letter":"Too short"}' "$candidate_token"
verify "Applications validate the cover letter length (422)" 422 '"cover_letter"' 'Too short'

request POST "$applications" "{\"cover_letter\":\"$cover_letter\",\"resume_url\":\"javascript:alert(1)\"}" "$candidate_token"
verify "Applications accept only http(s) résumé URLs (422)" 422 '"resume_url"'

request POST "$applications" "$application_json" "$candidate_token"
verify "Candidate applies for a published job (201, status Submitted)" 201 '"status":"Submitted"'
application_id="$(id_from_body)"

request POST "$applications" "$application_json" "$candidate_token"
verify "A duplicate application is rejected (409)" 409 '"detail"'

request GET "$FRONTEND_URL/api/me/applications" "" "$candidate_token"
verify "Candidate lists their applications with the job title (200)" 200 "\"job_title\":\"$app_job_title\""

request GET "$FRONTEND_URL/api/me/applications" "" "$employer_token"
verify "Employers have no candidate application list (403)" 403 '"detail"'

request GET "$applications" "" "$employer_token"
verify "Employer lists the applicants of their job with email (200)" 200 "\"candidate_email\":\"$candidate_email\""

request GET "$applications" "" "$other_employer_token"
verify "Employers cannot list applicants of other employers' jobs (403)" 403 '"detail"' "$candidate_email"

request GET "$applications" "" "$candidate_token"
verify "Candidates cannot list applicants (403)" 403 '"detail"'

status_url="$FRONTEND_URL/api/applications/$application_id/status"

request PATCH "$status_url" '{"status":"Reviewed"}' "$candidate_token"
verify "Candidates cannot change application statuses (403)" 403 '"detail"'

request PATCH "$status_url" '{"status":"Reviewed"}' "$other_employer_token"
verify "Other employers cannot change application statuses (403)" 403 '"detail"'

request PATCH "$status_url" '{"status":"Accepted"}' "$employer_token"
verify "Application statuses are validated (422)" 422 '"status"'

request PATCH "$status_url" '{"status":"Reviewed"}' "$employer_token"
verify "Employer marks the application as Reviewed (200)" 200 '"status":"Reviewed"'

request GET "$FRONTEND_URL/api/me/applications?job_id=$app_job_id" "" "$candidate_token"
verify "Candidate sees the updated status (200)" 200 '"status":"Reviewed"'

request PATCH "$jobs/$app_job_id" '{"status":"Closed"}' "$employer_token"
verify "Employer closes the job with an application (200)" 200 '"status":"Closed"'

request POST "$api/register" \
  "{\"email\":\"$second_candidate_email\",\"password\":\"$password\",\"role\":\"Candidate\"}"
request POST "$api/login" "{\"email\":\"$second_candidate_email\",\"password\":\"$password\"}"
verify "A second candidate logs in (200)" 200 '"access_token":"'
second_candidate_token="$(access_token_from_body)"

request POST "$applications" "$application_json" "$second_candidate_token"
verify "A closed job no longer accepts applications (409)" 409 '"detail"'

request GET "$FRONTEND_URL/api/me/applications?job_id=$app_job_id" "" "$candidate_token"
verify "The application is kept after closing, with the job marked closed" 200 '"job_status":"Closed"'

request GET "$applications" "" "$employer_token"
verify "The employer still sees the applicants of the closed job" 200 '"total":1'

if ((failures > 0)); then
  printf '\n%d smoke check(s) failed.\n' "$failures"
  exit 1
fi
printf '\nAll smoke checks passed.\n'
