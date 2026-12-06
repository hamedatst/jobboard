"""Exercise a disposable M1 project with the real database, API and frontend proxy."""

import json
import os
import secrets
import subprocess
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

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


def main():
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
        sql("""
            INSERT INTO users (email, password_hash, role) VALUES
                ('employer@example.test', 'disabled', 'Employer'),
                ('candidate@example.test', 'disabled', 'Candidate');
            INSERT INTO jobs (employer_id, title, company_name, description, location,
                              work_mode, employment_type)
                SELECT id, 'Test job', 'Test employer', 'Temporary persistence test description',
                       'Ferrara', 'Remote', 'Full-time' FROM users WHERE role = 'Employer';
            INSERT INTO applications (job_id, candidate_id, cover_letter)
                SELECT jobs.id, users.id, 'Temporary test cover letter'
                FROM jobs CROSS JOIN users WHERE users.role = 'Candidate';
        """)

        compose("stop", "db")
        expect_health(backend, 503, "unavailable")
        expect_health(frontend, 503, "unavailable")
        compose("up", "--wait", "--wait-timeout", "90", "db")
        expect_health(backend, 200, "ok")
        expect_health(frontend, 200, "ok")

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
        print("Startup, recovery and persistence passed")
    finally:
        compose("down", "--volumes")


if __name__ == "__main__":
    main()
