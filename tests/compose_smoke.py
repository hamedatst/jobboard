"""Exercise a disposable JobBoard project with the real database, API and frontend proxy."""

import argparse
import json
import os
import secrets
import subprocess
from pathlib import Path
from urllib.error import HTTPError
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
            or "password" in result
            or "password_hash" in result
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
    return token, user


def main():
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
        expect_health(frontend, 200, "ok")
        expect_health(backend, 200, "ok")
        password = secrets.token_urlsafe(16)
        token, user = check_accounts(frontend, password)
        sql("""
            INSERT INTO jobs (employer_id, title, company_name, description, location,
                              work_mode, employment_type)
                SELECT id, 'Test job', 'Test employer', 'Temporary persistence test description',
                       'Ferrara', 'Remote', 'Full-time' FROM users WHERE role = 'Employer';
        """)
        job_id = int(sql("SELECT id FROM jobs"))
        submitted = api(
            frontend,
            f"jobs/{job_id}/applications",
            201,
            {"cover_letter": "Temporary test cover letter"},
            token,
        )
        assert submitted["status"] == "Submitted" and submitted["resume_url"] is None

        compose("stop", "db")
        expect_health(backend, 503, "unavailable")
        expect_health(frontend, 503, "unavailable")
        auth(backend, "me", 503, token=token)
        api(backend, "me/applications", 503, token=token)
        compose("up", "--wait", "--wait-timeout", "90", "db")
        expect_health(backend, 200, "ok")
        expect_health(frontend, 200, "ok")

        if auth(backend, "me", 200, token=token) != user:
            raise AssertionError("Current user did not recover with PostgreSQL")

        assert api(frontend, "me/applications", 200, token=token)["items"] == [
            submitted | {"job_title": "Test job"}
        ]
        compose("down")
        compose("up", "--wait", "--wait-timeout", "120")
        expect_health(url("frontend", 80), 200, "ok")
        result = sql("""
            SELECT e.email, j.title, j.status, c.email, a.status
            FROM applications a JOIN jobs j ON j.id = a.job_id
            JOIN users e ON e.id = j.employer_id JOIN users c ON c.id = a.candidate_id;
        """)
        if (
            result
            != "employer@example.test|Test job|Published|candidate@example.test|Submitted"
        ):
            raise AssertionError(
                "Related rows or their defaults did not survive recreation"
            )
        frontend = url("frontend", 80)
        auth(frontend, "me", 401, token=token)
        login = auth(
            frontend, "login", 200, {"email": user["email"], "password": password}
        )
        if auth(frontend, "me", 200, token=login["access_token"]) != user:
            raise AssertionError("Account did not survive container recreation")
        assert api(frontend, "me/applications", 200, token=login["access_token"])[
            "items"
        ] == [submitted | {"job_title": "Test job"}]
        print("Startup, recovery and persistence passed")
        from applications_smoke import check_applications
        from jobs_smoke import check_jobs

        check_jobs(frontend, api, sql, password, login["access_token"])
        check_applications(frontend, api, sql, password, login["access_token"])
        if args.browser:
            from browser_smoke import check_browser

            check_browser(frontend)
    finally:
        compose("down", "--volumes")


if __name__ == "__main__":
    main()
