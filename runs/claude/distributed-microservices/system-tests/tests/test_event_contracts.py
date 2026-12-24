"""Cross-service event contract: what Identity and Jobs publish, Applications can apply.

The producers run their real use cases through their own HTTP APIs (in-process, on SQLite) and
hand over their outbox exactly as the relay would publish it. The consumer validates and applies
those messages with its real event processor, then answers requests from its read models. Each
service runs in its own Python process, because every service is a separate code base.

The broker transport itself (RabbitMQ routing, persistence, redelivery) is part of the external
evaluation.
"""

import json
from typing import Any

import pytest

from tests.conftest import run_python, service_dir

TOKEN_HELPERS = """
import base64
from datetime import UTC, datetime, timedelta

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

KEY = Ed25519PrivateKey.generate()
PUBLIC_KEY = base64.b64encode(
    KEY.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
).decode()


def bearer(user_id, role):
    now = datetime.now(UTC)
    claims = {"sub": str(user_id), "role": role, "iat": now, "exp": now + timedelta(minutes=5),
              "iss": "jobboard-identity", "aud": "jobboard-api"}
    return {"Authorization": "Bearer " + jwt.encode(claims, KEY, algorithm="EdDSA")}
"""

DATABASE_HELPERS = """
import asyncio
import atexit
import shutil
import tempfile

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db import models
from app.db.base import Base


async def database():
    directory = tempfile.mkdtemp()
    atexit.register(shutil.rmtree, directory, ignore_errors=True)
    url = f"sqlite+aiosqlite:///{directory}/service.db"
    engine = create_async_engine(url)
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    return url, engine


def client(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://service")
"""

PUBLISHED_OUTBOX = """
    async with async_sessionmaker(engine)() as session:
        events = (await session.scalars(select(OutboxEvent).order_by(OutboxEvent.id))).all()
        for event in events:
            print(to_envelope(event, producer=PRODUCER).to_bytes().decode())
    await engine.dispose()
"""

IDENTITY_PRODUCER = (
    DATABASE_HELPERS
    + """
from argon2 import PasswordHasher as Argon2Hasher

from app.config import Settings
from app.db.models import OutboxEvent
from app.events.relay import to_envelope
from app.main import create_app
from app.security.keys import encode_private_key
from app.security.passwords import PasswordHasher
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

PRODUCER = "identity"


async def main():
    url, engine = await database()
    settings = Settings(database_url=url, events_enabled=False,
                        jwt_private_key=encode_private_key(Ed25519PrivateKey.generate()))
    hasher = PasswordHasher(Argon2Hasher(time_cost=1, memory_cost=8, parallelism=1))
    app = create_app(settings, password_hasher=hasher)
    async with app.router.lifespan_context(app), client(app) as http:
        response = await http.post("/api/auth/register", json={
            "email": "Ada@Example.com", "password": "correct horse battery", "role": "Candidate"})
        assert response.status_code == 201, response.text
"""
    + PUBLISHED_OUTBOX
    + """
asyncio.run(main())
"""
)

JOBS_PRODUCER = (
    TOKEN_HELPERS
    + DATABASE_HELPERS
    + """
from app.config import Settings
from app.db.models import OutboxEvent
from app.events.relay import to_envelope
from app.main import create_app

PRODUCER = "jobs"
EMPLOYER = bearer(21, "Employer")
JOB = {"title": "Backend Engineer", "company_name": "Acme Corp", "location": "Berlin",
       "description": "Build and operate the services behind our recruitment platform.",
       "work_mode": "Hybrid", "employment_type": "Full-time"}


async def main():
    url, engine = await database()
    app = create_app(Settings(database_url=url, events_enabled=False, jwt_public_key=PUBLIC_KEY))
    async with app.router.lifespan_context(app), client(app) as http:
        job = (await http.post("/api/jobs", json=JOB, headers=EMPLOYER)).json()
        for change in ({"title": "Staff Backend Engineer"}, {"status": "Closed"}):
            response = await http.patch(f"/api/jobs/{job['id']}", json=change, headers=EMPLOYER)
            assert response.status_code == 200, response.text
"""
    + PUBLISHED_OUTBOX
    + """
asyncio.run(main())
"""
)

APPLICATIONS_CONSUMER = (
    TOKEN_HELPERS
    + DATABASE_HELPERS
    + """
import json
import sys

from app.config import Settings
from app.db.models import JobSnapshot, UserSnapshot
from app.events.contracts import CONSUMED_EVENT_TYPES
from app.events.envelope import EventEnvelope
from app.events.handlers import build_handlers
from app.events.processor import EventProcessor
from app.main import create_app


async def main():
    messages = [line for line in sys.stdin.read().splitlines() if line]
    url, engine = await database()
    processor = EventProcessor(async_sessionmaker(engine, expire_on_commit=False), build_handlers())
    envelopes = [EventEnvelope.model_validate_json(message) for message in messages]
    result = {
        "unsubscribed": [
            e.event_type for e in envelopes if e.event_type not in CONSUMED_EVENT_TYPES
        ],
        "outcomes": [(await processor.process(e)).value for e in envelopes],
        "redelivery": (await processor.process(envelopes[0])).value,
    }
    async with async_sessionmaker(engine)() as session:
        result["jobs"] = [
            {"job_id": j.job_id, "employer_id": j.employer_id, "title": j.title,
             "company_name": j.company_name, "status": j.status, "version": j.version}
            for j in (await session.scalars(select(JobSnapshot))).all()
        ]
        result["users"] = [
            {"user_id": u.user_id, "email": u.email, "role": u.role}
            for u in (await session.scalars(select(UserSnapshot))).all()
        ]
    job_id = result["jobs"][0]["job_id"]
    app = create_app(Settings(database_url=url, events_enabled=False, jwt_public_key=PUBLIC_KEY))
    async with app.router.lifespan_context(app), client(app) as http:
        applied = await http.post(f"/api/jobs/{job_id}/applications",
                                  json={"cover_letter": "I would love to join your team."},
                                  headers=bearer(result["users"][0]["user_id"], "Candidate"))
        result["application"] = [applied.status_code, applied.json().get("code")]
        owner = await http.get(f"/api/jobs/{job_id}/applications", headers=bearer(21, "Employer"))
        other = await http.get(f"/api/jobs/{job_id}/applications", headers=bearer(22, "Employer"))
        result["owner_listing"] = owner.status_code
        result["other_employer_listing"] = other.status_code
    await engine.dispose()
    print(json.dumps(result))

asyncio.run(main())
"""
)


@pytest.fixture(scope="module")
def identity_messages() -> list[str]:
    return run_python(service_dir("identity"), IDENTITY_PRODUCER).splitlines()


@pytest.fixture(scope="module")
def jobs_messages() -> list[str]:
    return run_python(service_dir("jobs"), JOBS_PRODUCER).splitlines()


@pytest.fixture(scope="module")
def consumed(identity_messages: list[str], jobs_messages: list[str]) -> dict[str, Any]:
    output = run_python(
        service_dir("applications"),
        APPLICATIONS_CONSUMER,
        stdin="\n".join(identity_messages + jobs_messages),
    )
    result: dict[str, Any] = json.loads(output)
    return result


def test_producers_publish_the_documented_events(
    identity_messages: list[str], jobs_messages: list[str]
) -> None:
    published = [json.loads(message) for message in identity_messages + jobs_messages]

    assert [(m["producer"], m["event_type"]) for m in published] == [
        ("identity", "user.registered"),
        ("jobs", "job.created"),
        ("jobs", "job.updated"),
        ("jobs", "job.closed"),
    ]
    assert all(
        set(m) == {"event_id", "event_type", "event_version", "occurred_at", "producer", "data"}
        for m in published
    )


def test_the_consumer_subscribes_to_and_applies_every_published_event(
    consumed: dict[str, Any],
) -> None:
    assert consumed["unsubscribed"] == []
    assert consumed["outcomes"] == ["applied"] * 4
    assert consumed["redelivery"] == "duplicate"  # duplicate deliveries have no effect


def test_the_read_models_reflect_the_producers_data(consumed: dict[str, Any]) -> None:
    assert consumed["users"] == [{"user_id": 1, "email": "Ada@Example.com", "role": "Candidate"}]
    assert consumed["jobs"] == [
        {
            "job_id": 1,
            "employer_id": 21,
            "title": "Staff Backend Engineer",
            "company_name": "Acme Corp",
            "status": "Closed",
            "version": 3,
        }
    ]


def test_the_consumer_enforces_the_replicated_status_and_ownership(
    consumed: dict[str, Any],
) -> None:
    assert consumed["application"] == [409, "job_closed"]
    assert consumed["owner_listing"] == 200
    assert consumed["other_employer_listing"] == 403
