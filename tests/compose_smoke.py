"""Exercise a disposable JobBoard project with the real database, API and frontend proxy."""

import argparse
import json
import os
import secrets
import subprocess
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "jobboard-smoke-" + secrets.token_hex(6)
ENV = {
    **os.environ,
    "POSTGRES_DB": "jobboard",
    "POSTGRES_USER": "jobboard",
    "POSTGRES_PASSWORD": secrets.token_hex(24),
    "BACKEND_PORT": "0",
    "FRONTEND_PORT": "0",
}


def compose(*args, capture=False):
    result = subprocess.run(
        ["docker", "compose", "-f", "compose.yaml", "-p", PROJECT, *args],
        cwd=ROOT,
        env=ENV,
        check=True,
        text=True,
        stdout=subprocess.PIPE if capture else None,
    )
    if capture:
        return result.stdout.strip()


def sql(statement):
    return compose(
        "exec",
        "-T",
        "db",
        "psql",
        "-XAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "jobboard",
        "-d",
        "jobboard",
        "-c",
        statement,
        capture=True,
    )


def url(service, port):
    return "http://" + compose("port", service, str(port), capture=True)


def expect_health(base, code, status):
    try:
        response = urlopen(base + "/api/health", timeout=10)
    except HTTPError as exc:
        response = exc
    with response:
        if response.status != code or json.load(response) != {"status": status}:
            raise AssertionError(
                f"{base}: expected {code} {status}, got {response.status}"
            )
    print(f"{base}/api/health returned {code} {status}")


def wait_until_ready(base):
    # A process restart can briefly refuse connections or return a proxy error.
    deadline = time.monotonic() + 60
    while True:
        try:
            expect_health(base, 200, "ok")
            return
        except (URLError, ConnectionError, TimeoutError, AssertionError, ValueError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)


def contains_credentials(value):
    if isinstance(value, dict):
        return bool({"password", "password_hash"} & value.keys()) or any(
            contains_credentials(item) for item in value.values()
        )
    if isinstance(value, list):
        return any(contains_credentials(item) for item in value)
    return False


def api(base, path, expected, body=None, token=None, method=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    request = Request(f"{base}/api/{path}", data=data, headers=headers, method=method)
    try:
        response = urlopen(request, timeout=10)
    except HTTPError as exc:
        response = exc
    with response:
        result = json.load(response)
        if (
            response.status
            not in (expected if isinstance(expected, tuple) else (expected,))
            or response.headers.get_content_type() != "application/json"
            or contains_credentials(result)
        ):
            raise AssertionError(
                f"{path}: expected safe HTTP {expected}, got {response.status}"
            )
        return result


def auth(base, path, expected, body=None, token=None):
    return api(base, "auth/" + path, expected, body, token)


def check_accounts(base, password):
    auth(base, "me", 401)
    auth(base, "me", 401, token="invalid")
    sessions = {}
    for role in ["Employer", "Candidate"]:
        email = role.lower() + "@example.test"
        credentials = {"email": email, "password": password}
        body = credentials | {"role": role}
        auth(base, "register", 422, body | {"password": "short"})
        auth(base, "register", 422, body | {"role": "Invalid"})
        auth(base, "register", 422, body | {"email": "bad@"})
        user = auth(base, "register", 201, body)
        if user != {"id": user["id"], "email": email, "role": role}:
            raise AssertionError("Unexpected registration response")
        auth(base, "register", 409, body | {"email": email.upper()})
        auth(base, "login", 401, credentials | {"password": "wrong"})
        token = auth(base, "login", 200, credentials | {"email": email.upper()})[
            "access_token"
        ]
        if auth(base, "me", 200, token=token) != user:
            raise AssertionError("Bearer token returned a different account")
        sessions[role] = (user, token)
    if (
        sql(
            "SELECT count(DISTINCT password_hash) FROM users WHERE password_hash LIKE 'pbkdf2_sha256$%'"
        )
        != "2"
    ):
        raise AssertionError("Expected independent password hashes")
    print(
        "Account validation, registration, login, bearer authentication and password storage passed"
    )
    return sessions


def check_persistence(frontend, password, sessions):
    owner, employer_token = sessions["Employer"]
    candidate, token = sessions["Candidate"]
    fields = {
        "title": "Test job",
        "company_name": "Test employer",
        "description": "Temporary persistence test description",
        "location": "Ferrara",
        "work_mode": "Remote",
        "employment_type": "Full-time",
    }
    job = api(frontend, "jobs", 201, fields, employer_token)
    assert job["employer_id"] == owner["id"] and job["status"] == "Published"
    path = f"jobs/{job['id']}"
    search = "jobs?q=EmPloyer&location=RRA&work_mode=Remote&employment_type=Full-time"
    assert api(frontend, search, 200)["items"] == [job]
    assert api(frontend, path, 200) == job
    applications = path + "/applications"
    letter = {"cover_letter": "Temporary test cover letter"}
    entry = api(frontend, applications, 201, letter, token)
    assert entry["status"] == "Submitted" and entry["resume_url"] is None
    assert entry["job_id"] == job["id"] and entry["candidate_id"] == candidate["id"]
    review = f"applications/{entry['id']}/status"
    change = {"status": "Reviewed"}
    sql((ROOT / "tests" / "integrity.sql").read_text())

    def check_records():
        assert api(frontend, path, 200) == job
        assert api(frontend, "me/applications", 200, token=token)["items"] == [
            entry | {"job_title": job["title"]}
        ]
        assert api(frontend, applications, 200, token=employer_token)["items"] == [
            entry | {"candidate_email": candidate["email"]}
        ]

    def sign_in_again(user, old_token):
        auth(frontend, "me", 401, token=old_token)
        credentials = {"email": user["email"], "password": password}
        fresh = auth(frontend, "login", 200, credentials)["access_token"]
        assert auth(frontend, "me", 200, token=fresh) == user
        return fresh

    compose("restart", "backend")
    backend = url("backend", 8000)
    wait_until_ready(backend)
    wait_until_ready(frontend)
    token = sign_in_again(candidate, token)
    employer_token = sign_in_again(owner, employer_token)
    check_records()
    api(frontend, applications, 409, letter, token)

    compose("stop", "db")
    expect_health(backend, 503, "unavailable")
    expect_health(frontend, 503, "unavailable")
    auth(backend, "me", 503, token=token)
    api(frontend, "jobs", 503)
    api(frontend, "me/applications", 503, token=token)
    api(frontend, review, 503, change, employer_token, "PATCH")
    compose("up", "--wait", "--wait-timeout", "90", "db")
    wait_until_ready(backend)
    wait_until_ready(frontend)
    assert auth(backend, "me", 200, token=token) == candidate
    check_records()
    reviewed = api(frontend, review, 200, change, employer_token, "PATCH")
    assert reviewed == entry | change | {"updated_at": reviewed["updated_at"]}
    entry = reviewed
    check_records()

    compose("down")
    compose("up", "--wait", "--wait-timeout", "120")
    frontend = url("frontend", 80)
    wait_until_ready(frontend)
    token = sign_in_again(candidate, token)
    employer_token = sign_in_again(owner, employer_token)
    check_records()
    api(frontend, applications, 409, letter, token)
    assert sql("SELECT count(*) FROM applications") == "1"
    print(
        "API workflow, integrity, backend restart, outage recovery and volume persistence passed"
    )
    return frontend, token


def main():
    if not __debug__:
        raise RuntimeError(
            "Run the smoke suite without Python optimization so assertions execute."
        )
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--browser", action="store_true", help="Also run the Playwright checks"
    )
    args = parser.parse_args()
    compose("config", "--quiet")
    compose("version")
    compose("ps", "--quiet")  # Check engine access before registering cleanup.
    try:
        compose("up", "--build", "--wait", "--wait-timeout", "120")
        frontend = url("frontend", 80)
        backend = url("backend", 8000)
        with urlopen(frontend, timeout=10) as response:
            if b'<div id="root">' not in response.read():
                raise AssertionError("Missing frontend entry point")
        wait_until_ready(frontend)
        expect_health(backend, 200, "ok")
        assert api(frontend, "jobs", 200) == {
            "page": 1,
            "page_size": 10,
            "total": 0,
            "items": [],
        }
        assert sql("SELECT count(*) FROM users") == "0"
        assert sql("SELECT count(*) FROM applications") == "0"
        password = secrets.token_urlsafe(16)
        sessions = check_accounts(frontend, password)
        frontend, token = check_persistence(frontend, password, sessions)
        from applications_smoke import check_applications
        from jobs_smoke import check_jobs

        check_jobs(frontend, api, sql, password, token)
        check_applications(frontend, api, sql, password, token)
        if args.browser:
            from browser_smoke import check_browser

            check_browser(frontend)
    finally:
        compose("down", "--volumes")


if __name__ == "__main__":
    main()
