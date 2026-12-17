"""Opt-in fault and retention checks on the external runner's disposable project."""

import os
import subprocess
from pathlib import Path
from time import monotonic, sleep

import httpx
import pytest

from integration.support import credentials, job_fields, login, register

ROOT = Path(__file__).resolve().parents[2]
LETTER = {"cover_letter": "I design and build accessible applications."}


@pytest.fixture
def compose():
    project = os.environ.get("JOBBOARD_EVAL_PROJECT")
    if not project:
        pytest.skip("Set JOBBOARD_EVAL_PROJECT to exercise a disposable Compose stack")

    def run(*args, stdin=None):
        result = subprocess.run(
            ["docker", "compose", "-p", project, "-f", "compose.yaml", *args],
            cwd=ROOT,
            input=stdin,
            text=True,
            stdout=subprocess.PIPE,
            check=True,
            timeout=240,
        )
        return result.stdout.strip()

    return run


def wait_health(client, status, timeout=90):
    deadline = monotonic() + timeout
    last = None
    while monotonic() < deadline:
        try:
            response = client.get("/api/health")
            last = response.status_code
            if last == status:
                assert response.json()["status"] == (
                    "ok" if status == 200 else "unavailable"
                )
                return
        except httpx.TransportError as exc:
            last = type(exc).__name__
        sleep(0.5)
    pytest.fail(f"Gateway health did not reach {status}; last result was {last}")


@pytest.fixture
def client(compose):
    # Derive the target from the same project that receives the stop/restart commands.
    address = compose("port", "gateway", "8000")
    with httpx.Client(base_url=f"http://{address}", timeout=10, trust_env=False) as api:
        wait_health(api, 200)
        yield api


def create_job(client, owner):
    response = client.post("/api/jobs", json=job_fields(), headers=owner)
    assert response.status_code == 201
    return response.json()


def submit(client, path, candidate, expected=201):
    # Readiness checks cover the databases. Give reconnecting projection workers
    # time to catch up, retrying only their explicit temporary-unavailable response.
    deadline = monotonic() + 45
    while True:
        response = client.post(path, headers=candidate, json=LETTER)
        waiting = response.status_code == 503 and response.json().get("detail") == (
            "Application service temporarily unavailable"
        )
        if not waiting or monotonic() >= deadline:
            assert response.status_code == expected
            return response.json()
        sleep(0.5)


def test_domain_records_survive_outages_restart_and_recreation(compose, client):
    owner_login, candidate_login = credentials(), credentials()
    employer, owner = register(client, "Employer", owner_login)
    person, candidate = register(client, "Candidate", candidate_login)
    job = create_job(client, owner)
    posting = f"/api/jobs/{job['id']}"
    applicants = f"{posting}/applications"
    tracking = "/api/me/applications"
    application = submit(client, applicants, candidate)
    review = f"/api/applications/{application['id']}/status"

    for database, path, headers in [
        ("identity-db", "/api/auth/me", candidate),
        ("jobs-db", posting, owner),
        ("applications-db", tracking, candidate),
    ]:
        try:
            compose("stop", database)
            wait_health(client, 503)
            assert client.get(path, headers=headers).status_code == 503
            if database == "identity-db":
                # Jobs authorizes an existing bearer with Identity offline.
                assert client.get("/api/employer/jobs", headers=owner).json()[
                    "items"
                ] == [job]
        finally:
            compose("start", database)
        wait_health(client, 200)
        assert client.get(path, headers=headers).status_code == 200

    update = client.patch(review, headers=owner, json={"status": "Reviewed"})
    assert update.status_code == 200
    reviewed = update.json()
    assert reviewed["id"] == application["id"] and reviewed["status"] == "Reviewed"
    closed = client.patch(posting, headers=owner, json={"status": "Closed"})
    assert closed.status_code == 200 and closed.json()["status"] == "Closed"

    def check_retained():
        # Login again so this check does not require access tokens to survive restarts.
        owner = login(client, owner_login)
        candidate = login(client, candidate_login)
        assert client.get("/api/auth/me", headers=owner).json() == employer
        assert client.get("/api/auth/me", headers=candidate).json() == person
        assert client.get(posting, headers=owner).json() == closed.json()
        assert client.get(posting).status_code == 404
        tracked = client.get(tracking, headers=candidate).json()
        assert tracked["total"] == 1
        assert tracked["items"] == [{**reviewed, "job_title": job["title"]}]
        listed = client.get(applicants, headers=owner).json()
        assert listed["total"] == 1
        assert listed["items"] == [{**reviewed, "candidate_email": person["email"]}]

    compose("restart", "--no-deps", "identity", "jobs", "applications", "gateway")
    wait_health(client, 200)
    check_retained()
    compose("up", "-d", "--force-recreate", "--wait", "--wait-timeout", "180")
    wait_health(client, 200)
    check_retained()

    # Exercise new writes and uniqueness constraints on the recovered databases.
    owner = login(client, owner_login)
    _, fresh = register(client, "Candidate")
    submit(client, applicants, fresh, expected=409)
    new_posting = create_job(client, owner)
    new_path = f"/api/jobs/{new_posting['id']}/applications"
    submit(client, new_path, fresh)
    submit(client, new_path, fresh, expected=409)
    assert client.get(new_path, headers=owner).json()["total"] == 1


def query(compose, service, sql, record_id):
    return compose(
        "exec",
        "-T",
        f"{service}-db",
        "psql",
        "-XAtq",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        f"{service}_owner",
        "-d",
        service,
        "-v",
        f"id={record_id}",
        "-f",
        "-",
        stdin=sql,
    )


def test_stored_password_and_database_constraints(compose, client):
    _, owner = register(client, "Employer")
    person, candidate = register(client, "Candidate")
    job = create_job(client, owner)
    path = f"/api/jobs/{job['id']}/applications"
    application = submit(client, path, candidate)
    assert (
        query(
            compose,
            "identity",
            "SELECT password_hash LIKE '$argon2id$%' FROM users WHERE id = :'id';",
            person["id"],
        )
        == "t"
    )

    # Each attempted write runs in its own rolled-back transaction. Ask psql
    # for the SQLSTATE so an unrelated database error cannot satisfy the test.
    for job_ref, candidate_ref, expected in [
        ("job_id", "candidate_id", "23505"),
        ("gen_random_uuid()", "candidate_id", "23503"),
        ("job_id", "gen_random_uuid()", "23503"),
    ]:
        result = query(
            compose,
            "applications",
            "BEGIN;\n\\set ON_ERROR_STOP off\n"
            "INSERT INTO applications (job_id, candidate_id, cover_letter) "
            f"SELECT {job_ref}, {candidate_ref}, cover_letter FROM applications WHERE id = :'id';\n"
            "\\echo :SQLSTATE\nROLLBACK;",
            application["id"],
        )
        assert result == expected
    assert client.get(path, headers=owner).json()["total"] == 1


def test_confirmed_events_survive_broker_restart_and_duplicate_delivery(
    compose, client
):
    _, owner = register(client, "Employer")
    _, candidate = register(client, "Candidate")
    job = create_job(client, owner)
    posting = f"/api/jobs/{job['id']}"
    applicants = f"{posting}/applications"
    application = submit(client, applicants, candidate)
    scope = "payload->'job'->>'id' = :'id'"
    title = "Senior systems designer"

    try:
        compose("stop", "broker")
        late_user, late = register(client, "Candidate")
        for patch in ({"title": title}, {"status": "Closed"}):
            assert client.patch(posting, headers=owner, json=patch).status_code == 200
        assert client.get(posting).status_code == 404
        # The local projection still says Published. Submission must fail closed.
        assert (
            client.post(applicants, headers=candidate, json=LETTER).status_code == 503
        )

        # Replay the two real envelopes in reverse order after the originals.
        # This models a retried delivery, including a stale Published revision.
        copies = query(
            compose,
            "jobs",
            f"INSERT INTO job_outbox (payload) SELECT payload FROM job_outbox WHERE {scope} "
            "ORDER BY sequence DESC RETURNING payload->>'revision';",
            job["id"],
        )
        assert sorted(copies.splitlines()) == ["2", "3"]
        compose("stop", "applications")
        compose("restart", "--no-deps", "identity", "jobs")
        compose("start", "broker")

        # Wait for both publishers to confirm while Applications is stopped.
        # Only the durable queues can deliver the pending records after this restart.
        deadline = monotonic() + 90
        while monotonic() < deadline:
            pending = query(
                compose,
                "jobs",
                f"SELECT count(*) FROM job_outbox WHERE {scope};",
                job["id"],
            )
            sent = query(
                compose,
                "identity",
                "SELECT published FROM candidate_announcements WHERE candidate_id = :'id';",
                late_user["id"],
            )
            if pending == "0" and sent == "t":
                break
            sleep(0.5)
        else:
            pytest.fail("Publishers did not drain the job and candidate outboxes")
        compose("restart", "--no-deps", "broker")
    finally:
        compose("start", "broker", "applications")

    wait_health(client, 200)
    # This request waits for the candidate announcement and an up-to-date checkpoint.
    submit(client, applicants, late, expected=409)
    listed = client.get(applicants, headers=owner).json()
    assert listed["job_title"] == title and listed["total"] == 1
    assert listed["items"][0]["id"] == application["id"]
    assert client.get("/api/me/applications", headers=late).json()["total"] == 0
