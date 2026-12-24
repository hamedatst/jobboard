# Shared helpers of the JobBoard check scripts (sourced, not executed).
#
#   request METHOD URL [JSON_BODY] [BEARER_TOKEN]   send a request -> $status, $body
#   verify DESCRIPTION STATUS [BODY_PART] [FORBIDDEN_BODY_PART]
#                                                   check the last response, print PASS/FAIL
#   check DESCRIPTION URL STATUS [BODY_PART]        GET and verify
#   access_token_from_body / id_from_body           read fields of the last response
#   wait_for_health URL STATUS TIMEOUT_SECONDS      poll a health endpoint
#   finish                                          print the summary and set the exit code
#
# Requires bash, curl and sed.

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

# wait_for_health URL EXPECTED_STATUS TIMEOUT_SECONDS
# Polls URL once per second until it returns EXPECTED_STATUS; counts a failure on timeout.
wait_for_health() {
  local url="$1" expected="$2" timeout="$3" code=""
  for ((elapsed = 0; elapsed < timeout; elapsed++)); do
    code="$(curl --silent --output /dev/null --max-time 5 --write-out '%{http_code}' "$url" || true)"
    if [[ "$code" == "$expected" ]]; then
      printf 'PASS  %s returns HTTP %s\n' "$url" "$expected"
      return 0
    fi
    sleep 1
  done
  printf 'FAIL  expected HTTP %s from %s within %ss, last status: %s\n' \
    "$expected" "$url" "$timeout" "${code:-none}"
  failures=$((failures + 1))
  return 1
}

# Prints the summary; exits with status 1 if any check failed.
finish() {
  if ((failures > 0)); then
    printf '\n%d check(s) failed.\n' "$failures"
    exit 1
  fi
  printf '\nAll checks passed.\n'
}
