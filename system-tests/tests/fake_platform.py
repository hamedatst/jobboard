"""An in-memory stand-in for a running JobBoard system, used to test smoke_test.py itself.

It implements the public API as the README documents it, including the status codes, plus
the frontend's static pages and the effect of ``docker compose stop/start`` on the databases.
Like the real Applications service, it answers from a read model of jobs and users that events
update; ``replication_lag`` delays each event by that many requests, so the smoke test's waits for
replication are exercised. Options inject single faults, so that the tests can show that the
smoke test detects them. It is deliberately simple: the real behaviour is verified by each
service's own tests.
"""

import json
import re
from collections.abc import Callable
from typing import Any
from urllib.parse import parse_qsl, urlsplit

from smoke_test import HttpResponse, UnreachableError

Handler = Callable[..., tuple[int, Any]]
WORK_MODES = {"Remote", "Hybrid", "On-site"}
EMPLOYMENT_TYPES = {"Full-time", "Part-time", "Internship"}
STATUSES = {"Submitted", "Reviewed", "Rejected"}
SERVICE_OF_PATH = [
    ("applications", re.compile(r"^/api/(jobs/\d+/applications|me/applications|applications/)")),
    ("identity", re.compile(r"^/api/auth/")),
    ("jobs", re.compile(r"^/api/(jobs|employer/jobs)")),
]
JOB_FIELDS = ("title", "company_name", "description", "location", "work_mode", "employment_type")
SNAPSHOT_FIELDS = ("id", "employer_id", "title", "company_name", "status")


class FakePlatform:
    def __init__(
        self,
        *,
        gateway_url: str = "http://localhost:8000",
        frontend_url: str = "http://localhost:3000",
        replication_lag: int = 0,
        closed_jobs_accept_applications: bool = False,
        ignore_outages: bool = False,
        outage_stops_service: bool = False,
    ) -> None:
        self.gateway_host = urlsplit(gateway_url).netloc
        self.frontend_host = urlsplit(frontend_url).netloc
        self.replication_lag = replication_lag
        self.closed_jobs_accept_applications = closed_jobs_accept_applications
        self.ignore_outages = ignore_outages
        self.outage_stops_service = outage_stops_service
        self.users: dict[int, dict[str, Any]] = {}
        self.jobs: dict[int, dict[str, Any]] = {}
        self.applications: dict[int, dict[str, Any]] = {}
        # The Applications service's read model, updated by (possibly delayed) events.
        self.job_snapshots: dict[int, dict[str, Any]] = {}
        self.user_emails: dict[int, str] = {}
        self._events: list[list[Any]] = []  # [requests until delivery, model, key, value]
        self.unreplicated_job_requests = 0
        self.stopped: set[str] = set()
        self.compose_calls: list[tuple[str, ...]] = []
        self.hosts: set[str] = set()
        self._ticks = 0
        self._routes: list[tuple[str, re.Pattern[str], Handler]] = [
            ("GET", re.compile(r"^/api/health$"), self.health),
            ("POST", re.compile(r"^/api/auth/register$"), self.register),
            ("POST", re.compile(r"^/api/auth/login$"), self.login),
            ("GET", re.compile(r"^/api/auth/me$"), self.me),
            ("GET", re.compile(r"^/api/jobs$"), self.search),
            ("POST", re.compile(r"^/api/jobs$"), self.create_job),
            ("GET", re.compile(r"^/api/jobs/(\d+)$"), self.job_details),
            ("PATCH", re.compile(r"^/api/jobs/(\d+)$"), self.update_job),
            ("GET", re.compile(r"^/api/employer/jobs$"), self.employer_jobs),
            ("POST", re.compile(r"^/api/jobs/(\d+)/applications$"), self.apply),
            ("GET", re.compile(r"^/api/jobs/(\d+)/applications$"), self.applicants),
            ("GET", re.compile(r"^/api/me/applications$"), self.own_applications),
            ("PATCH", re.compile(r"^/api/applications/(\d+)/status$"), self.set_status),
        ]

    # Transport and Compose -------------------------------------------------------------------

    def __call__(
        self, method: str, url: str, body: bytes | None, headers: dict[str, str]
    ) -> HttpResponse:
        parts = urlsplit(url)
        if parts.netloc not in {self.gateway_host, self.frontend_host}:
            raise UnreachableError(f"{method} {url}: unknown host")
        self.hosts.add(parts.netloc)
        self.deliver_events(elapsed_requests=1)
        if parts.netloc == self.frontend_host and not parts.path.startswith("/api/"):
            return HttpResponse(200, {"content-type": "text/html"}, '<div id="root"></div>')
        service = next(
            (name for name, pattern in SERVICE_OF_PATH if pattern.match(parts.path)), None
        )
        if service is not None and f"{service}-db" in self.stopped:
            return self.respond(503, {"detail": "The service is temporarily unavailable."})
        token = headers.get("Authorization", "").removeprefix("Bearer ")
        user = self.users.get(int(token[6:])) if re.fullmatch(r"token-\d+", token) else None
        if "Authorization" in headers and user is None:
            return self.respond(401, {"detail": "Invalid access token."})
        payload = json.loads(body) if body else None
        params = dict(parse_qsl(parts.query))
        for route_method, pattern, handler in self._routes:
            match = pattern.match(parts.path)
            if match and route_method == method:
                status, data = handler(
                    *map(int, match.groups()), user=user, body=payload, params=params
                )
                return self.respond(status, data)
        return self.respond(404, {"detail": "Not Found"})

    def compose(self, *arguments: str) -> None:
        self.compose_calls.append(arguments)
        command, *services = arguments
        if self.ignore_outages:
            return
        if command == "stop":
            self.stopped.update(services)
        elif command == "start":
            self.stopped.difference_update(services)

    def publish(self, model: dict[int, Any], key: int, value: Any) -> None:
        """Queue an event for the Applications read model (``replication_lag`` requests)."""
        self._events.append([self.replication_lag, model, key, value])
        self.deliver_events(elapsed_requests=0)

    def deliver_events(self, *, elapsed_requests: int) -> None:
        for event in self._events:
            event[0] -= elapsed_requests
        while self._events and self._events[0][0] <= 0:  # in order, like the single queue
            _, model, key, value = self._events.pop(0)
            model[key] = value

    def publish_job(self, job: dict[str, Any]) -> None:
        self.publish(self.job_snapshots, job["id"], {key: job[key] for key in SNAPSHOT_FIELDS})

    @staticmethod
    def respond(status: int, data: Any) -> HttpResponse:
        return HttpResponse(status, {"content-type": "application/json"}, json.dumps(data))

    def now(self) -> str:
        self._ticks += 1
        return f"2026-12-23T10:{self._ticks // 60:02d}:{self._ticks % 60:02d}Z"

    # Health and accounts ---------------------------------------------------------------------

    def health(self, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        # A stopped database makes its service report "unavailable"; a service that cannot be
        # reached at all is reported by the gateway with the database "unknown".
        down = "unknown" if self.outage_stops_service else "unavailable"
        services = [
            {
                "name": name,
                "status": "unavailable" if f"{name}-db" in self.stopped else "ok",
                "database": down if f"{name}-db" in self.stopped else "ok",
            }
            for name in ("identity", "jobs", "applications")
        ]
        healthy = not self.stopped
        return (200 if healthy else 503), {
            "status": "ok" if healthy else "unavailable",
            "gateway": "ok",
            "services": services,
        }

    def register(self, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        email, password, role = body.get("email", ""), body.get("password", ""), body.get("role")
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(password) < 8:
            return 422, {"detail": [{"msg": "invalid"}]}
        if role not in {"Candidate", "Employer"}:
            return 422, {"detail": [{"msg": "invalid role"}]}
        if any(existing["email"].lower() == email.lower() for existing in self.users.values()):
            return 409, {"detail": "An account with this email address already exists."}
        account = {"id": len(self.users) + 1, "email": email, "role": role, "password": password}
        self.users[account["id"]] = account
        self.publish(self.user_emails, account["id"], email)
        return 201, self.public_user(account)

    @staticmethod
    def public_user(account: dict[str, Any]) -> dict[str, Any]:
        return {key: account[key] for key in ("id", "email", "role")}

    def login(self, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        for account in self.users.values():
            if (
                account["email"].lower() == body["email"].lower()
                and account["password"] == body["password"]
            ):
                return 200, {
                    "access_token": f"token-{account['id']}",
                    "token_type": "bearer",
                    "expires_in": 3600,
                    "user": self.public_user(account),
                }
        return 401, {"detail": "Incorrect email or password."}

    def me(self, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        return (200, self.public_user(user)) if user else (401, {"detail": "Not authenticated."})

    # Jobs ------------------------------------------------------------------------------------

    @staticmethod
    def invalid_job_fields(fields: dict[str, Any]) -> bool:
        limits = {"title": (3, 120), "company_name": (2, 100), "description": (30, 5000)}
        limits["location"] = (2, 100)
        return any(
            not isinstance(fields[key], str) or not low <= len(fields[key].strip()) <= high
            for key, (low, high) in limits.items()
            if key in fields
        ) or (
            fields.get("work_mode", "Remote") not in WORK_MODES
            or fields.get("employment_type", "Full-time") not in EMPLOYMENT_TYPES
            or fields.get("status", "Published") not in {"Published", "Closed"}
        )

    def create_job(self, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        if not all(key in body for key in JOB_FIELDS) or self.invalid_job_fields(body):
            return 422, {"detail": [{"msg": "invalid"}]}
        if user["role"] != "Employer":
            return 403, {"detail": "Only employer accounts can manage jobs."}
        stamp = self.now()
        job = {"id": len(self.jobs) + 1, "employer_id": user["id"]}
        job |= {key: body[key] for key in JOB_FIELDS}
        job |= {"status": "Published", "created_at": stamp, "updated_at": stamp}
        self.jobs[job["id"]] = job
        self.publish_job(job)
        return 201, job

    def visible(self, job_id: int, user: Any) -> dict[str, Any] | None:
        job = self.jobs.get(job_id)
        if job is None or (
            job["status"] == "Closed" and (user or {}).get("id") != job["employer_id"]
        ):
            return None
        return job

    def job_details(self, job_id: int, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        job = self.visible(job_id, user)
        return (200, job) if job else (404, {"detail": "Job not found."})

    def update_job(self, job_id: int, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        if self.invalid_job_fields(body):
            return 422, {"detail": [{"msg": "invalid"}]}
        job = self.jobs.get(job_id)
        if job is None:
            return 404, {"detail": "Job not found."}
        if user["role"] != "Employer" or job["employer_id"] != user["id"]:
            return 403, {"detail": "You can only change your own job postings."}
        job.update(body)
        job["updated_at"] = self.now()
        self.publish_job(job)
        return 200, job

    @staticmethod
    def page(found: list[dict[str, Any]], params: dict[str, str]) -> tuple[int, Any]:
        try:
            page, size = int(params.get("page", "1")), int(params.get("page_size", "10"))
        except ValueError:
            return 422, {"detail": [{"msg": "invalid"}]}
        if page < 1 or size < 1:
            return 422, {"detail": [{"msg": "invalid"}]}
        ordered = sorted(found, key=lambda item: item["id"], reverse=True)
        items = ordered[(page - 1) * size : page * size]
        return 200, {"items": items, "page": page, "page_size": size, "total": len(found)}

    def search(self, *, user: Any, body: Any, params: dict[str, str]) -> tuple[int, Any]:
        if (
            params.get("work_mode", "Remote") not in WORK_MODES
            or params.get("employment_type", "Full-time") not in EMPLOYMENT_TYPES
        ):
            return 422, {"detail": [{"msg": "invalid"}]}
        q, location = params.get("q", "").lower(), params.get("location", "").lower()
        found = [
            job
            for job in self.jobs.values()
            if job["status"] == "Published"
            and (q in job["title"].lower() or q in job["company_name"].lower())
            and location in job["location"].lower()
            and params.get("work_mode", job["work_mode"]) == job["work_mode"]
            and params.get("employment_type", job["employment_type"]) == job["employment_type"]
        ]
        return self.page(found, params)

    def employer_jobs(self, *, user: Any, body: Any, params: dict[str, str]) -> tuple[int, Any]:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        if user["role"] != "Employer":
            return 403, {"detail": "Only employer accounts can manage jobs."}
        return self.page(
            [job for job in self.jobs.values() if job["employer_id"] == user["id"]], params
        )

    # Applications ----------------------------------------------------------------------------

    def apply(self, job_id: int, *, user: Any, body: Any, params: Any) -> tuple[int, Any]:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        letter, resume = str(body.get("cover_letter", "")).strip(), body.get("resume_url")
        if not 20 <= len(letter) <= 1000 or (
            resume is not None and not re.fullmatch(r"https?://[^\s/]+(/\S*)?", resume)
        ):
            return 422, {"detail": [{"msg": "invalid"}]}
        if user["role"] != "Candidate":
            return 403, {"detail": "Only candidate accounts can apply for jobs."}
        job = self.job_snapshots.get(job_id)
        if job is None:
            self.unreplicated_job_requests += job_id in self.jobs
            return 404, {"detail": "Job not found."}
        if any(
            a["job_id"] == job_id and a["candidate_id"] == user["id"]
            for a in self.applications.values()
        ):
            return 409, {
                "detail": "You have already applied for this job.",
                "code": "duplicate_application",
            }
        if job["status"] == "Closed" and not self.closed_jobs_accept_applications:
            return 409, {"detail": "This job is closed.", "code": "job_closed"}
        stamp = self.now()
        application = {
            "id": len(self.applications) + 1,
            "job_id": job_id,
            "candidate_id": user["id"],
        }
        application |= {"cover_letter": letter, "resume_url": resume, "status": "Submitted"}
        application |= {"created_at": stamp, "updated_at": stamp}
        self.applications[application["id"]] = application
        return 201, application

    def own_applications(self, *, user: Any, body: Any, params: dict[str, str]) -> tuple[int, Any]:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        if user["role"] != "Candidate":
            return 403, {"detail": "Only candidate accounts can track applications."}
        own = [
            application
            | {
                "job_title": self.job_snapshots[application["job_id"]]["title"],
                "company_name": self.job_snapshots[application["job_id"]]["company_name"],
                "job_status": self.job_snapshots[application["job_id"]]["status"],
            }
            for application in self.applications.values()
            if application["candidate_id"] == user["id"]
        ]
        return self.page(own, params)

    def owned_job(self, job_id: int, user: Any) -> tuple[int, Any] | None:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        if user["role"] != "Employer":
            return 403, {"detail": "Only employer accounts can review applications."}
        job = self.job_snapshots.get(job_id)
        if job is None:
            return 404, {"detail": "Job not found."}
        if job["employer_id"] != user["id"]:
            return 403, {"detail": "You can only review applications to your own job postings."}
        return None

    def applicants(
        self, job_id: int, *, user: Any, body: Any, params: dict[str, str]
    ) -> tuple[int, Any]:
        refusal = self.owned_job(job_id, user)
        if refusal:
            return refusal
        found = [
            application | {"candidate_email": self.user_emails.get(application["candidate_id"])}
            for application in self.applications.values()
            if application["job_id"] == job_id
        ]
        return self.page(found, params)

    def set_status(
        self, application_id: int, *, user: Any, body: Any, params: Any
    ) -> tuple[int, Any]:
        if user is None:
            return 401, {"detail": "Not authenticated."}
        if body.get("status") not in STATUSES:
            return 422, {"detail": [{"msg": "invalid"}]}
        if user["role"] != "Employer":
            return 403, {"detail": "Only employer accounts can review applications."}
        application = self.applications.get(application_id)
        if application is None:
            return 404, {"detail": "Application not found."}
        refusal = self.owned_job(application["job_id"], user)
        if refusal:
            return refusal
        application["status"] = body["status"]
        application["updated_at"] = self.now()
        return 200, application
