import importlib
import json
import sys
from contextlib import ExitStack
from dataclasses import dataclass
from pathlib import Path

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.exc import OperationalError

ROOT = Path(__file__).resolve().parent.parent
SERVICES_DIR = ROOT / "services"
SHARED_JWT_SECRET = "integrated-e2e-test-jwt-secret-min-32-chars"


@dataclass
class LoadedServiceModule:
    create_app: object
    settings_cls: object
    base: object | None = None
    outbox_relay_cls: object | None = None


def _load_service(service_name: str, settings_cls_name: str) -> LoadedServiceModule:
    """Import a service's FastAPI factory in isolation without colliding on `app`."""
    service_dir = str(SERVICES_DIR / service_name)
    saved_app_modules = {
        key: mod
        for key, mod in sys.modules.items()
        if key == "app" or key.startswith("app.")
    }
    for key in list(saved_app_modules.keys()):
        sys.modules.pop(key, None)

    sys.path.insert(0, service_dir)
    try:
        main_mod = importlib.import_module("app.main")
        config_mod = importlib.import_module("app.core.config")
        base = None
        if service_name != "gateway":
            base_mod = importlib.import_module("app.db.base")
            importlib.import_module("app.db.models")
            base = base_mod.Base
        outbox_relay_cls = None
        if service_name == "jobs":
            relay_mod = importlib.import_module("app.events.outbox_relay")
            outbox_relay_cls = relay_mod.OutboxRelay
        return LoadedServiceModule(
            create_app=main_mod.create_app,
            settings_cls=getattr(config_mod, settings_cls_name),
            base=base,
            outbox_relay_cls=outbox_relay_cls,
        )
    finally:
        sys.path.remove(service_dir)
        for key in list(sys.modules.keys()):
            if key == "app" or key.startswith("app."):
                sys.modules.pop(key, None)
        sys.modules.update(saved_app_modules)


class _MultiServiceASGITransport(httpx.AsyncBaseTransport):
    """Routes gateway HTTP calls in-process to each microservice's real ASGI app."""

    def __init__(self, host_to_app: dict[str, FastAPI]) -> None:
        self._transports = {
            host: httpx.ASGITransport(app=app) for host, app in host_to_app.items()
        }

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        transport = self._transports.get(request.url.host)
        if transport is None:
            raise httpx.ConnectError(f"Unknown upstream host: {request.url.host}")
        return await transport.handle_async_request(request)

    async def aclose(self) -> None:
        for transport in self._transports.values():
            await transport.aclose()


class _IntegratedStack:
    """Runs real Gateway, Identity, Jobs, and Applications apps over persistent per-service DBs."""

    def __init__(self, db_dir: Path) -> None:
        self._db_dir = db_dir
        self._gateway_mod = _load_service("gateway", "GatewaySettings")
        self._identity_mod = _load_service("identity", "IdentitySettings")
        self._jobs_mod = _load_service("jobs", "JobsSettings")
        self._applications_mod = _load_service("applications", "ApplicationsSettings")

        self._stack: ExitStack | None = None
        self.gateway_client: TestClient | None = None
        self.identity_app: FastAPI | None = None
        self.jobs_app: FastAPI | None = None
        self.applications_app: FastAPI | None = None
        self.identity_engine: Engine | None = None
        self.jobs_engine: Engine | None = None
        self.applications_engine: Engine | None = None
        self.delivered_raw_events: list[bytes] = []

    def start(self) -> TestClient:
        self._stack = ExitStack()

        def _make_engine(filename: str, base) -> Engine:
            db_path = self._db_dir / filename
            engine = create_engine(
                f"sqlite+pysqlite:///{db_path}",
                connect_args={"check_same_thread": False},
            )
            base.metadata.create_all(engine)
            self._stack.callback(engine.dispose)  # type: ignore[union-attr]
            return engine

        identity_engine = _make_engine("identity.db", self._identity_mod.base)
        jobs_engine = _make_engine("jobs.db", self._jobs_mod.base)
        applications_engine = _make_engine("applications.db", self._applications_mod.base)
        self.identity_engine = identity_engine
        self.jobs_engine = jobs_engine
        self.applications_engine = applications_engine

        identity_app = self._identity_mod.create_app(
            settings=self._identity_mod.settings_cls(
                database_url=f"sqlite+pysqlite:///{self._db_dir / 'identity.db'}",
                broker_url="amqp://guest:guest@broker:5672/%2F",
                jwt_secret=SHARED_JWT_SECRET,
            ),
            engine=identity_engine,
        )
        jobs_app = self._jobs_mod.create_app(
            settings=self._jobs_mod.settings_cls(
                database_url=f"sqlite+pysqlite:///{self._db_dir / 'jobs.db'}",
                broker_url="amqp://guest:guest@broker:5672/%2F",
                jwt_secret=SHARED_JWT_SECRET,
                enable_outbox_relay=False,
            ),
            engine=jobs_engine,
        )
        applications_app = self._applications_mod.create_app(
            settings=self._applications_mod.settings_cls(
                database_url=f"sqlite+pysqlite:///{self._db_dir / 'applications.db'}",
                broker_url="amqp://guest:guest@broker:5672/%2F",
                jwt_secret=SHARED_JWT_SECRET,
                enable_event_consumer=False,
                projection_wait_attempts=0,
            ),
            engine=applications_engine,
        )

        # Enter each service's real FastAPI lifespan
        self._stack.enter_context(TestClient(identity_app))
        self._stack.enter_context(TestClient(jobs_app))
        self._stack.enter_context(TestClient(applications_app))

        # Wire Jobs outbox -> JSON serialization -> Applications idempotent projector
        delivered = self.delivered_raw_events

        class _InProcessBrokerBridge:
            def publish(self, envelope) -> None:
                raw = json.dumps(envelope.to_dict()).encode("utf-8")
                delivered.append(raw)
                applications_app.state.event_projector.handle_raw_message(raw)

        relay = self._jobs_mod.outbox_relay_cls(
            job_repository=jobs_app.state.job_repository,
            publisher=_InProcessBrokerBridge(),
        )
        jobs_app.state.jobs_service._on_outbox_enqueued = relay.flush_now

        gateway_transport = _MultiServiceASGITransport(
            {
                "identity.local": identity_app,
                "jobs.local": jobs_app,
                "applications.local": applications_app,
            }
        )
        gateway_app = self._gateway_mod.create_app(
            settings=self._gateway_mod.settings_cls(
                identity_service_url="http://identity.local",
                jobs_service_url="http://jobs.local",
                applications_service_url="http://applications.local",
            ),
            transport=gateway_transport,
        )
        self.identity_app = identity_app
        self.jobs_app = jobs_app
        self.applications_app = applications_app
        self.gateway_client = self._stack.enter_context(TestClient(gateway_app))
        return self.gateway_client

    def stop(self) -> None:
        if self._stack is not None:
            self._stack.close()
            self._stack = None
            self.gateway_client = None


def test_complete_srs_evaluation_scenarios_restart_persistence_and_db_recovery(
    tmp_path: Path, monkeypatch
) -> None:
    stack = _IntegratedStack(tmp_path)
    try:
        client = stack.start()

        # 1. Aggregated health check returns 200 when all services and DBs are up
        health_ok = client.get("/api/health")
        assert health_ok.status_code == 200
        assert health_ok.json()["status"] == "ok"

        # 2. Candidate, Owner Employer, and Second Employer register and log in
        cand_reg = client.post(
            "/api/auth/register",
            json={
                "email": "candidate@example.test",
                "password": "password123",
                "role": "Candidate",
            },
        )
        assert cand_reg.status_code == 201
        assert "password_hash" not in cand_reg.json()

        dup_reg = client.post(
            "/api/auth/register",
            json={
                "email": "CANDIDATE@EXAMPLE.TEST",
                "password": "password123",
                "role": "Candidate",
            },
        )
        assert dup_reg.status_code == 409

        owner_reg = client.post(
            "/api/auth/register",
            json={"email": "owner@example.test", "password": "password123", "role": "Employer"},
        )
        assert owner_reg.status_code == 201

        other_emp_reg = client.post(
            "/api/auth/register",
            json={"email": "other@example.test", "password": "password123", "role": "Employer"},
        )
        assert other_emp_reg.status_code == 201

        cand_token = client.post(
            "/api/auth/login",
            json={"email": "candidate@example.test", "password": "password123"},
        ).json()["access_token"]
        owner_token = client.post(
            "/api/auth/login",
            json={"email": "owner@example.test", "password": "password123"},
        ).json()["access_token"]
        other_emp_token = client.post(
            "/api/auth/login",
            json={"email": "other@example.test", "password": "password123"},
        ).json()["access_token"]

        cand_headers = {"Authorization": f"Bearer {cand_token}"}
        owner_headers = {"Authorization": f"Bearer {owner_token}"}
        other_emp_headers = {"Authorization": f"Bearer {other_emp_token}"}

        assert client.get("/api/auth/me", headers=cand_headers).status_code == 200
        assert client.get("/api/auth/me").status_code == 401

        # 3. Candidate cannot publish jobs (403); Employer publishes valid job (201)
        job_payload = {
            "title": "Senior Microservices Engineer",
            "company_name": "Ferrara Systems",
            "description": (
                "Build resilient event-driven microservices with FastAPI, PostgreSQL, and RabbitMQ."
            ),
            "location": "Ferrara, Italy",
            "work_mode": "Hybrid",
            "employment_type": "Full-time",
        }
        assert client.post("/api/jobs", json=job_payload, headers=cand_headers).status_code == 403

        created_job = client.post("/api/jobs", json=job_payload, headers=owner_headers)
        assert created_job.status_code == 201
        job_id = created_job.json()["id"]
        assert created_job.json()["status"] == "Published"

        # 4. Public user finds job via search and filters, and views full details
        search = client.get(
            "/api/jobs",
            params={
                "q": "ferrara",
                "location": "italy",
                "work_mode": "Hybrid",
                "employment_type": "Full-time",
            },
        )
        assert search.status_code == 200
        assert search.json()["total"] == 1
        assert search.json()["items"][0]["id"] == job_id
        assert client.get(f"/api/jobs/{job_id}").status_code == 200

        # 5. Another employer cannot modify owner's job (403)
        assert (
            client.patch(
                f"/api/jobs/{job_id}",
                json={"title": "Unauthorized Edit"},
                headers=other_emp_headers,
            ).status_code
            == 403
        )

        # 6. Candidate submits application (201); Employer cannot apply (403); duplicate gets 409
        apply_payload = {
            "cover_letter": (
                "I have extensive experience designing FastAPI microservices and PostgreSQL schemas."
            ),
            "resume_url": "https://example.test/resume.pdf",
        }
        assert (
            client.post(
                f"/api/jobs/{job_id}/applications", json=apply_payload, headers=owner_headers
            ).status_code
            == 403
        )
        applied = client.post(
            f"/api/jobs/{job_id}/applications", json=apply_payload, headers=cand_headers
        )
        assert applied.status_code == 201
        app_id = applied.json()["id"]
        assert applied.json()["status"] == "Submitted"

        assert (
            client.post(
                f"/api/jobs/{job_id}/applications", json=apply_payload, headers=cand_headers
            ).status_code
            == 409
        )

        # 7. Simulate full backend restart with persistent DB files retained
        stack.stop()
        client = stack.start()

        # All persisted data survives restart and existing JWT still validates locally
        persisted_apps = client.get("/api/me/applications", headers=cand_headers)
        assert persisted_apps.status_code == 200
        assert persisted_apps.json()["total"] == 1
        assert persisted_apps.json()["items"][0]["id"] == app_id
        assert persisted_apps.json()["items"][0]["job_title"] == "Senior Microservices Engineer"

        # 8. Owning employer reviews applicants and updates status to Reviewed
        assert (
            client.get(f"/api/jobs/{job_id}/applications", headers=other_emp_headers).status_code
            == 403
        )
        applicants = client.get(f"/api/jobs/{job_id}/applications", headers=owner_headers)
        assert applicants.status_code == 200
        assert applicants.json()["items"][0]["candidate_email"] == "candidate@example.test"

        # Candidate cannot modify status (403); owner updates to Reviewed (200)
        assert (
            client.patch(
                f"/api/applications/{app_id}/status",
                json={"status": "Reviewed"},
                headers=cand_headers,
            ).status_code
            == 403
        )
        reviewed = client.patch(
            f"/api/applications/{app_id}/status",
            json={"status": "Reviewed"},
            headers=owner_headers,
        )
        assert reviewed.status_code == 200
        assert reviewed.json()["status"] == "Reviewed"

        # Candidate sees updated status
        cand_after_review = client.get("/api/me/applications", headers=cand_headers)
        assert cand_after_review.json()["items"][0]["status"] == "Reviewed"

        # 9. Owner closes job -> excluded from public search, 404 on public detail,
        # rejects new applications with 409, and retains existing application
        closed = client.patch(
            f"/api/jobs/{job_id}", json={"status": "Closed"}, headers=owner_headers
        )
        assert closed.status_code == 200
        assert closed.json()["status"] == "Closed"

        assert client.get("/api/jobs").json()["total"] == 0
        assert client.get(f"/api/jobs/{job_id}").status_code == 404
        assert client.get(f"/api/jobs/{job_id}", headers=owner_headers).status_code == 200
        assert client.get("/api/employer/jobs", headers=owner_headers).json()["total"] == 1

        # Second candidate cannot apply to closed job (409)
        cand2_reg = client.post(
            "/api/auth/register",
            json={"email": "cand2@example.test", "password": "password123", "role": "Candidate"},
        )
        assert cand2_reg.status_code == 201
        cand2_token = client.post(
            "/api/auth/login",
            json={"email": "cand2@example.test", "password": "password123"},
        ).json()["access_token"]
        assert (
            client.post(
                f"/api/jobs/{job_id}/applications",
                json=apply_payload,
                headers={"Authorization": f"Bearer {cand2_token}"},
            ).status_code
            == 409
        )

        # Retained application remains visible to both candidate and employer
        assert client.get("/api/me/applications", headers=cand_headers).json()["total"] == 1
        assert (
            client.get(f"/api/jobs/{job_id}/applications", headers=owner_headers).json()["total"]
            == 1
        )

        # 10. Duplicate broker delivery of recorded events is idempotent
        assert len(stack.delivered_raw_events) >= 2
        for raw_event in stack.delivered_raw_events:
            assert (
                stack.applications_app.state.event_projector.handle_raw_message(raw_event) is False
            )

        # 11. Temporary database outage across all three service DBs ->
        # /api/health and DB-dependent requests return 503, then recover to 200 without loss
        assert stack.identity_engine is not None
        assert stack.jobs_engine is not None
        assert stack.applications_engine is not None
        db_outage = True

        for engine in (stack.identity_engine, stack.jobs_engine, stack.applications_engine):
            original_connect = engine.connect

            def _make_flaky(orig):
                def flaky_connect(*args, **kwargs):
                    if db_outage:
                        raise OperationalError("SELECT 1", {}, Exception("database stopped"))
                    return orig(*args, **kwargs)

                return flaky_connect

            monkeypatch.setattr(engine, "connect", _make_flaky(original_connect))

        degraded_health = client.get("/api/health")
        assert degraded_health.status_code == 503
        assert degraded_health.json()["services"]["identity"]["database"] == "unavailable"
        assert degraded_health.json()["services"]["jobs"]["database"] == "unavailable"
        assert degraded_health.json()["services"]["applications"]["database"] == "unavailable"

        # Database-dependent endpoints return HTTP 503 (never 500) during outage
        assert client.get("/api/jobs").status_code == 503
        assert client.get("/api/me/applications", headers=cand_headers).status_code == 503
        assert (
            client.patch(
                f"/api/applications/{app_id}/status",
                json={"status": "Rejected"},
                headers=owner_headers,
            ).status_code
            == 503
        )
        assert client.get("/api/auth/me", headers=cand_headers).status_code == 503

        # Recovery restores 200 health and all persisted operations without data loss
        db_outage = False
        recovered_health = client.get("/api/health")
        assert recovered_health.status_code == 200
        assert recovered_health.json()["status"] == "ok"
        assert client.get("/api/jobs").status_code == 200
        assert client.get("/api/employer/jobs", headers=owner_headers).json()["total"] == 1
        assert client.get("/api/me/applications", headers=cand_headers).json()["total"] == 1
        assert (
            client.patch(
                f"/api/applications/{app_id}/status",
                json={"status": "Rejected"},
                headers=owner_headers,
            ).status_code
            == 200
        )
        assert client.get("/api/auth/me", headers=cand_headers).status_code == 200
    finally:
        stack.stop()
