#!/usr/bin/env python3
"""End-to-end smoke test of a running JobBoard system (SRS evaluation scenarios).

Start the system first (``docker compose up -d --wait``), then run from the repository root:

    python3 system-tests/smoke_test.py                 # API workflows through the gateway
    python3 system-tests/smoke_test.py --restart       # ... plus persistence across a restart
    python3 system-tests/smoke_test.py --outage        # ... plus database outages and recovery

Only the Python 3.10+ standard library is needed. Every run creates its own accounts and jobs
(unique email addresses and a run tag in the job titles), so it can be repeated against the
same databases. ``--restart`` and ``--outage`` run ``docker compose`` and must be started from
the repository root. The exit status is 0 when every check passed.
"""

from __future__ import annotations

import argparse
import json
import secrets
import shlex
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, TextIO

PASSWORD = "correct horse battery"
COVER_LETTER = "I have built recruitment platforms for five years and would love to join you."
UNKNOWN_ID = 9_000_000_000_000
BACKEND_SERVICES = ("gateway", "identity", "jobs", "applications")
DATABASES = {"identity": "identity-db", "jobs": "jobs-db", "applications": "applications-db"}
# Seconds to wait for an event to reach the Applications read model. Normally milliseconds, but
# after a broker or database outage the outbox relay may back off for up to 30 s.
REPLICATION_TIMEOUT = 45.0
# Docker Compose commands get this many seconds on top of --wait before they are stopped.
COMPOSE_GRACE = 180.0


# --- HTTP ---------------------------------------------------------------------------------------


class UnreachableError(Exception):
    """The server could not be reached at all (connection refused, DNS failure, timeout)."""


@dataclass(frozen=True)
class HttpResponse:
    status: int
    headers: dict[str, str]
    body: str

    def json(self) -> Any:
        try:
            return json.loads(self.body)
        except ValueError:
            return None


Transport = Callable[[str, str, bytes | None, dict[str, str]], HttpResponse]


def urllib_transport(timeout: float) -> Transport:
    """Send requests with urllib, ignoring proxy settings (the system runs locally)."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def send(method: str, url: str, body: bytes | None, headers: dict[str, str]) -> HttpResponse:
        request = urllib.request.Request(url, data=body, method=method, headers=headers)
        try:
            with opener.open(request, timeout=timeout) as response:
                return HttpResponse(
                    response.status,
                    {key.lower(): value for key, value in response.headers.items()},
                    response.read().decode("utf-8", "replace"),
                )
        except urllib.error.HTTPError as error:
            return HttpResponse(
                error.code,
                {key.lower(): value for key, value in error.headers.items()},
                error.read().decode("utf-8", "replace"),
            )
        except (urllib.error.URLError, OSError) as error:
            raise UnreachableError(f"{method} {url}: {error}") from error

    return send


class Client:
    def __init__(self, base_url: str, transport: Transport) -> None:
        self.base_url = base_url.rstrip("/")
        self._transport = transport

    def request(
        self,
        method: str,
        path: str,
        *,
        body: object = None,
        token: str | None = None,
        params: dict[str, object] | None = None,
    ) -> HttpResponse:
        url = self.base_url + path
        if params:
            url += "?" + urllib.parse.urlencode(params)
        headers = {"Accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        return self._transport(method, url, data, headers)


# --- Checks -------------------------------------------------------------------------------------


class CheckFailedError(Exception):
    pass


@dataclass
class Report:
    out: TextIO
    passed: int = 0

    def section(self, title: str) -> None:
        print(f"\n== {title}", file=self.out, flush=True)

    def check(self, name: str, condition: bool, detail: object = "") -> None:
        if not condition:
            print(f"  FAIL  {name}", file=self.out, flush=True)
            raise CheckFailedError(f"{name}: {detail}" if detail != "" else name)
        self.passed += 1
        print(f"  ok    {name}", file=self.out, flush=True)

    def expect(self, name: str, response: HttpResponse, status: int) -> Any:
        detail = f"expected HTTP {status}, got {response.status}: {response.body[:300]}"
        self.check(name, response.status == status, detail)
        return response.json()


def has_timezone(value: object) -> bool:
    if not isinstance(value, str):
        return False
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).tzinfo is not None
    except ValueError:
        return False


def items(page: Any) -> list[dict[str, Any]]:
    found = page.get("items") if isinstance(page, dict) else None
    return [item for item in found if isinstance(item, dict)] if isinstance(found, list) else []


def ids(page: Any) -> list[Any]:
    return [item.get("id") for item in items(page)]


def first_item(page: Any) -> dict[str, Any]:
    found = items(page)
    return found[0] if found else {}


@dataclass
class Account:
    email: str
    role: str
    id: int = 0
    token: str = ""


@dataclass
class Context:
    tag: str
    accounts: dict[str, Account] = field(default_factory=dict)
    jobs: dict[str, dict[str, Any]] = field(default_factory=dict)
    applications: dict[str, dict[str, Any]] = field(default_factory=dict)

    def token(self, name: str) -> str:
        return self.accounts[name].token


class Compose:
    """Runs ``docker compose`` commands for the restart and outage checks."""

    def __init__(self, command: Sequence[str], timeout: float) -> None:
        self._command = list(command)
        self._timeout = timeout

    def __call__(self, *arguments: str) -> None:
        # The timeout stops a command (e.g. ``up --wait``) that would otherwise never return.
        subprocess.run([*self._command, *arguments], check=True, timeout=self._timeout)


@dataclass
class Waiter:
    """Polls a condition until it holds or a deadline passes."""

    timeout: float
    sleep: Callable[[float], None] = time.sleep
    clock: Callable[[], float] = time.monotonic
    interval: float = 1.0

    def until(self, condition: Callable[[], bool], timeout: float | None = None) -> bool:
        deadline = self.clock() + (self.timeout if timeout is None else timeout)
        while True:
            if condition():
                return True
            if self.clock() >= deadline:
                return False
            self.sleep(self.interval)


# --- Scenarios ----------------------------------------------------------------------------------


class SmokeTest:
    def __init__(
        self,
        api: Client,
        frontend: Client,
        report: Report,
        waiter: Waiter,
        compose: Callable[..., None],
    ) -> None:
        self.api = api
        self.frontend = frontend
        self.report = report
        self.wait = waiter
        self.compose = compose
        self.ctx = Context(tag=f"e2e{int(time.time())}{secrets.token_hex(2)}")

    # Helpers -------------------------------------------------------------------------------

    def health(self) -> HttpResponse | None:
        try:
            return self.api.request("GET", "/api/health")
        except UnreachableError:
            return None

    def require_health(
        self,
        status: int,
        name: str,
        timeout: float | None = None,
        until: Callable[[HttpResponse], bool] | None = None,
    ) -> HttpResponse:
        """Wait until GET /api/health answers ``status`` (and ``until`` holds for the response).

        Only the status is checked as ``name``; the caller checks what ``until`` waited for.
        """
        latest: list[HttpResponse | None] = [None]

        def reached() -> bool:
            response = latest[0] = self.health()
            return (
                response is not None
                and response.status == status
                and (until is None or until(response))
            )

        self.wait.until(reached, timeout)
        response = latest[0]
        detail = (
            "no response" if response is None else f"HTTP {response.status}: {response.body[:300]}"
        )
        self.report.check(name, response is not None and response.status == status, detail)
        assert response is not None  # noqa: S101  (narrowing: the check above has passed)
        return response

    def login(self, name: str) -> None:
        account = self.ctx.accounts[name]
        body = self.report.expect(
            f"{name} signs in",
            self.api.request(
                "POST", "/api/auth/login", body={"email": account.email, "password": PASSWORD}
            ),
            200,
        )
        account.token = str((body or {}).get("access_token", ""))

    def job_payload(
        self, title: str, company: str, location: str, mode: str, kind: str
    ) -> dict[str, str]:
        return {
            "title": f"{title} {self.ctx.tag}",
            "company_name": f"{company} {self.ctx.tag}",
            "description": f"{title} role at {company}. Build reliable services with a small team.",
            "location": location,
            "work_mode": mode,
            "employment_type": kind,
        }

    def search(self, **params: object) -> Any:
        return self.api.request("GET", "/api/jobs", params={"q": self.ctx.tag, **params}).json()

    def apply_once_job_is_known(
        self, job_id: object, body: dict[str, Any], token: str
    ) -> HttpResponse:
        """POST an application, repeating it while the Applications service answers 404.

        For a job that exists, a 404 only means that its job.created event has not reached the
        Applications read model yet (a documented replication window); nothing is stored then.
        """
        latest: list[HttpResponse | None] = [None]

        def job_known() -> bool:
            response = latest[0] = self.api.request(
                "POST", f"/api/jobs/{job_id}/applications", body=body, token=token
            )
            return response.status != 404

        self.wait.until(job_known, timeout=REPLICATION_TIMEOUT)
        assert latest[0] is not None  # noqa: S101  (narrowing: the condition ran at least once)
        return latest[0]

    @staticmethod
    def service_entries(response: HttpResponse) -> dict[str, dict[str, Any]]:
        """The ``services`` entries of a health report, by service name."""
        report = response.json()
        entries = report.get("services") if isinstance(report, dict) else None
        return {
            str(entry.get("name")): entry
            for entry in (entries if isinstance(entries, list) else [])
            if isinstance(entry, dict)
        }

    # Sections ------------------------------------------------------------------------------

    def platform(self) -> None:
        self.report.section("Platform (health, frontend, gateway)")
        response = self.require_health(
            200, "GET /api/health returns 200 when every service and database is available"
        )
        report = response.json()
        entries = report.get("services") if isinstance(report, dict) else None
        services = {entry.get("name"): entry for entry in entries or [] if isinstance(entry, dict)}
        self.report.check(
            "the health report covers the three services and their databases",
            all(
                services.get(name, {}).get("database") == "ok"
                for name in ("identity", "jobs", "applications")
            ),
            response.body[:300],
        )
        home = self.frontend.request("GET", "/")
        self.report.check(
            "the frontend serves the application",
            home.status == 200 and 'id="root"' in home.body,
            f"HTTP {home.status}",
        )
        deep_link = self.frontend.request("GET", "/applications")
        self.report.check(
            "client-side routes load the application",
            deep_link.status == 200 and 'id="root"' in deep_link.body,
            f"HTTP {deep_link.status}",
        )
        proxied = self.frontend.request("GET", "/api/health")
        self.report.check(
            "the frontend forwards /api to the gateway",
            proxied.status == 200 and (proxied.json() or {}).get("status") == "ok",
            f"HTTP {proxied.status}",
        )

    def accounts(self) -> None:
        self.report.section("Registration and authentication")
        tag = self.ctx.tag
        for name, role in (
            ("E1", "Employer"),
            ("E2", "Employer"),
            ("C", "Candidate"),
            ("C2", "Candidate"),
        ):
            account = Account(email=f"{name.lower()}-{tag}@example.com", role=role)
            body = self.report.expect(
                f"{name} registers as {role} (201)",
                self.api.request(
                    "POST",
                    "/api/auth/register",
                    body={"email": account.email, "password": PASSWORD, "role": role},
                ),
                201,
            )
            self.report.check(
                f"{name}'s user object has id, email and role and no password",
                isinstance(body, dict)
                and body.get("email") == account.email
                and body.get("role") == role
                and isinstance(body.get("id"), int)
                and not {"password", "password_hash"} & set(body),
                body,
            )
            account.id = body["id"]
            self.ctx.accounts[name] = account

        candidate = self.ctx.accounts["C"]
        self.report.expect(
            "a duplicate email in different letter case is rejected (409)",
            self.api.request(
                "POST",
                "/api/auth/register",
                body={"email": candidate.email.upper(), "password": PASSWORD, "role": "Candidate"},
            ),
            409,
        )
        for label, payload in (
            (
                "a short password",
                {"email": f"x-{tag}@example.com", "password": "short", "role": "Candidate"},
            ),
            (
                "an unknown role",
                {"email": f"y-{tag}@example.com", "password": PASSWORD, "role": "Admin"},
            ),
            (
                "an invalid email",
                {"email": "not-an-email", "password": PASSWORD, "role": "Candidate"},
            ),
        ):
            self.report.expect(
                f"registration with {label} is rejected (422)",
                self.api.request("POST", "/api/auth/register", body=payload),
                422,
            )

        for name in self.ctx.accounts:
            self.login(name)
        self.report.expect(
            "a wrong password is rejected (401)",
            self.api.request(
                "POST",
                "/api/auth/login",
                body={"email": candidate.email, "password": "wrong password"},
            ),
            401,
        )
        me = self.report.expect(
            "GET /api/auth/me returns the signed-in user",
            self.api.request("GET", "/api/auth/me", token=candidate.token),
            200,
        )
        self.report.check(
            "the current user is the candidate",
            isinstance(me, dict)
            and (me.get("id"), me.get("email"), me.get("role"))
            == (candidate.id, candidate.email, "Candidate"),
            me,
        )
        self.report.expect(
            "GET /api/auth/me without a token is rejected (401)",
            self.api.request("GET", "/api/auth/me"),
            401,
        )
        self.report.expect(
            "GET /api/auth/me with an invalid token is rejected (401)",
            self.api.request("GET", "/api/auth/me", token="not-a-token"),
            401,
        )

    def job_management(self) -> None:
        self.report.section("Job management and permissions")
        employer = self.ctx.accounts["E1"]
        for key, payload in (
            (
                "J1",
                self.job_payload(
                    "Backend Engineer", "Acme", "Berlin, Germany", "Hybrid", "Full-time"
                ),
            ),
            (
                "J2",
                self.job_payload(
                    "Data Analyst", "Globex", "Lisbon, Portugal", "Remote", "Part-time"
                ),
            ),
            ("J3", self.job_payload("Design Intern", "Initech", "Berlin", "On-site", "Internship")),
        ):
            job = self.report.expect(
                f"the employer publishes job {key} (201)",
                self.api.request("POST", "/api/jobs", body=payload, token=employer.token),
                201,
            )
            self.report.check(
                f"job {key} is Published, owned by the employer and timestamped with a timezone",
                isinstance(job, dict)
                and job.get("status") == "Published"
                and job.get("employer_id") == employer.id
                and all(job.get(name) == value for name, value in payload.items())
                and has_timezone(job.get("created_at"))
                and has_timezone(job.get("updated_at")),
                job,
            )
            self.ctx.jobs[key] = job

        valid = self.job_payload("Extra Role", "Acme", "Berlin", "Remote", "Full-time")
        self.report.expect(
            "a candidate cannot publish jobs (403)",
            self.api.request("POST", "/api/jobs", body=valid, token=self.ctx.token("C")),
            403,
        )
        self.report.expect(
            "an anonymous user cannot publish jobs (401)",
            self.api.request("POST", "/api/jobs", body=valid),
            401,
        )
        self.report.expect(
            "a job with a too-short title is rejected (422)",
            self.api.request(
                "POST", "/api/jobs", body={**valid, "title": "ab"}, token=employer.token
            ),
            422,
        )
        self.report.expect(
            "a job without a description is rejected (422)",
            self.api.request(
                "POST",
                "/api/jobs",
                body={key: value for key, value in valid.items() if key != "description"},
                token=employer.token,
            ),
            422,
        )

        j1 = self.ctx.jobs["J1"]
        details = self.report.expect(
            "anyone can open a published job's details",
            self.api.request("GET", f"/api/jobs/{j1['id']}"),
            200,
        )
        self.report.check("the details contain the complete description", details == j1, details)
        self.report.expect(
            "an unknown job is not found (404)",
            self.api.request("GET", f"/api/jobs/{UNKNOWN_ID}"),
            404,
        )

        change = {"title": f"Hijacked {self.ctx.tag}"}
        self.report.expect(
            "another employer cannot modify the job (403)",
            self.api.request(
                "PATCH", f"/api/jobs/{j1['id']}", body=change, token=self.ctx.token("E2")
            ),
            403,
        )
        self.report.expect(
            "a candidate cannot modify the job (403)",
            self.api.request(
                "PATCH", f"/api/jobs/{j1['id']}", body=change, token=self.ctx.token("C")
            ),
            403,
        )
        self.report.expect(
            "an anonymous user cannot modify the job (401)",
            self.api.request("PATCH", f"/api/jobs/{j1['id']}", body=change),
            401,
        )
        unchanged = self.api.request("GET", f"/api/jobs/{j1['id']}").json()
        self.report.check("the rejected changes left the job unchanged", unchanged == j1, unchanged)

        description = "Updated description: build reliable services with a small, friendly team."
        updated = self.report.expect(
            "the owner edits the job (200)",
            self.api.request(
                "PATCH",
                f"/api/jobs/{j1['id']}",
                body={"description": description},
                token=employer.token,
            ),
            200,
        )
        self.report.check(
            "the update is applied", (updated or {}).get("description") == description, updated
        )
        self.ctx.jobs["J1"] = updated
        self.report.expect(
            "an invalid work mode is rejected (422)",
            self.api.request(
                "PATCH", f"/api/jobs/{j1['id']}", body={"work_mode": "Office"}, token=employer.token
            ),
            422,
        )

        own = self.report.expect(
            "the employer lists their own jobs",
            self.api.request("GET", "/api/employer/jobs", token=employer.token),
            200,
        )
        expected = [self.ctx.jobs[key]["id"] for key in ("J3", "J2", "J1")]
        self.report.check(
            "the employer listing contains exactly their jobs, newest first",
            ids(own) == expected,
            own,
        )
        other = self.api.request("GET", "/api/employer/jobs", token=self.ctx.token("E2")).json()
        self.report.check(
            "another employer's listing does not contain them",
            isinstance(other, dict) and not set(expected) & set(ids(other)),
            other,
        )
        self.report.expect(
            "a candidate has no employer job listing (403)",
            self.api.request("GET", "/api/employer/jobs", token=self.ctx.token("C")),
            403,
        )

    def public_search(self) -> None:
        self.report.section("Public search, filters and pagination")
        j1, j2, j3 = (self.ctx.jobs[key]["id"] for key in ("J1", "J2", "J3"))
        tag = self.ctx.tag
        everything = self.search()
        self.report.check(
            "a guest finds the published jobs, newest first, with pagination fields",
            ids(everything) == [j3, j2, j1]
            and everything.get("total") == 3
            and everything.get("page") == 1
            and everything.get("page_size") == 10,
            everything,
        )
        cases: list[tuple[str, dict[str, object], list[int]]] = [
            ("text matching is case-insensitive", {"q": tag.upper()}, [j3, j2, j1]),
            ("search matches the title", {"q": f"ENGINEER {tag}"}, [j1]),
            ("search matches the company name", {"q": f"globex {tag}"}, [j2]),
            (
                "the location filter is a case-insensitive substring",
                {"location": "BERLIN"},
                [j3, j1],
            ),
            ("the work mode filter", {"work_mode": "Remote"}, [j2]),
            ("the employment type filter", {"employment_type": "Internship"}, [j3]),
            (
                "all filters must match",
                {"location": "berlin", "work_mode": "Hybrid", "employment_type": "Full-time"},
                [j1],
            ),
            ("no match gives an empty page", {"location": "berlin", "work_mode": "Remote"}, []),
        ]
        for name, params, expected in cases:
            page = self.search(**params)
            self.report.check(
                name, ids(page) == expected and page.get("total") == len(expected), page
            )

        first = self.search(page_size=2)
        second = self.search(page_size=2, page=2)
        self.report.check(
            "pages neither omit nor duplicate jobs",
            ids(first) == [j3, j2]
            and ids(second) == [j1]
            and first.get("total") == second.get("total") == 3
            and second.get("page") == 2
            and second.get("page_size") == 2,
            (first, second),
        )
        invalid: list[dict[str, object]] = [
            {"page": 0},
            {"page_size": 0},
            {"page": "first"},
            {"work_mode": "Office"},
        ]
        for params in invalid:
            self.report.expect(
                f"invalid search parameters {params} are rejected (422)",
                self.api.request("GET", "/api/jobs", params=params),
                422,
            )

    def applications(self) -> None:
        self.report.section("Applications and review")
        j1, j3 = self.ctx.jobs["J1"], self.ctx.jobs["J3"]
        candidate, employer = self.ctx.accounts["C"], self.ctx.accounts["E1"]
        resume = f"https://example.com/cv/{self.ctx.tag}.pdf"
        path = f"/api/jobs/{j1['id']}/applications"
        submission = {"cover_letter": COVER_LETTER, "resume_url": resume}

        application = self.report.expect(
            "a candidate applies for a published job (201)",
            self.apply_once_job_is_known(j1["id"], submission, candidate.token),
            201,
        )
        self.report.check(
            "the application is Submitted and references the job and the candidate",
            isinstance(application, dict)
            and application.get("status") == "Submitted"
            and application.get("job_id") == j1["id"]
            and application.get("candidate_id") == candidate.id
            and application.get("cover_letter") == COVER_LETTER
            and application.get("resume_url") == resume
            and has_timezone(application.get("created_at")),
            application,
        )
        self.ctx.applications["A1"] = application
        duplicate = self.report.expect(
            "a duplicate application is rejected (409)",
            self.api.request("POST", path, body=submission, token=candidate.token),
            409,
        )
        self.report.check(
            "the conflict is reported as duplicate_application",
            isinstance(duplicate, dict) and duplicate.get("code") == "duplicate_application",
            duplicate,
        )
        for name in ("E1", "E2"):
            self.report.expect(
                f"employer {name} cannot apply (403)",
                self.api.request("POST", path, body=submission, token=self.ctx.token(name)),
                403,
            )
        self.report.expect(
            "an anonymous user cannot apply (401)",
            self.api.request("POST", path, body=submission),
            401,
        )
        other = self.ctx.token("C2")
        for label, body in (
            ("a too-short cover letter", {"cover_letter": "Too short"}),
            ("a relative résumé URL", {"cover_letter": COVER_LETTER, "resume_url": "cv.pdf"}),
        ):
            self.report.expect(
                f"an application with {label} is rejected (422)",
                self.api.request("POST", path, body=body, token=other),
                422,
            )
        self.report.expect(
            "an application to an unknown job is not found (404)",
            self.api.request(
                "POST",
                f"/api/jobs/{UNKNOWN_ID}/applications",
                body={"cover_letter": COVER_LETTER},
                token=other,
            ),
            404,
        )
        second = self.report.expect(
            "another candidate applies without a résumé link (201)",
            self.apply_once_job_is_known(j3["id"], {"cover_letter": COVER_LETTER}, other),
            201,
        )
        self.report.check(
            "an omitted résumé link is stored as null",
            (second or {}).get("resume_url") is None,
            second,
        )
        self.ctx.applications["A2"] = second

        own = self.report.expect(
            "the candidate lists their applications",
            self.api.request("GET", "/api/me/applications", token=candidate.token),
            200,
        )
        item = first_item(own)
        self.report.check(
            "the candidate sees the job title, date and status of only their application",
            ids(own) == [application["id"]]
            and item.get("job_title") == j1["title"]
            and item.get("status") == "Submitted"
            and has_timezone(item.get("created_at")),
            own,
        )
        others = self.api.request("GET", "/api/me/applications", token=other).json()
        self.report.check(
            "another candidate cannot see them", ids(others) == [second["id"]], others
        )

        applicants_path = f"/api/jobs/{j1['id']}/applications"
        latest: list[Any] = [None]

        def email_replicated() -> bool:
            latest[0] = self.api.request("GET", applicants_path, token=employer.token).json()
            items = latest[0].get("items", []) if isinstance(latest[0], dict) else []
            return bool(items) and items[0].get("candidate_email") is not None

        self.wait.until(email_replicated, timeout=15)
        applicant = first_item(latest[0])
        self.report.check(
            "the employer sees the applicant's email, cover letter and résumé link",
            ids(latest[0]) == [application["id"]]
            and str(applicant.get("candidate_email", "")).lower() == candidate.email.lower()
            and applicant.get("cover_letter") == COVER_LETTER
            and applicant.get("resume_url") == resume,
            latest[0],
        )
        for name, status in (("E2", 403), ("C", 403)):
            self.report.expect(
                f"{name} cannot list the job's applicants ({status})",
                self.api.request("GET", applicants_path, token=self.ctx.token(name)),
                status,
            )

        status_path = f"/api/applications/{application['id']}/status"
        self.report.expect(
            "a candidate cannot change an application status (403)",
            self.api.request(
                "PATCH", status_path, body={"status": "Reviewed"}, token=candidate.token
            ),
            403,
        )
        self.report.expect(
            "another employer cannot change the status (403)",
            self.api.request(
                "PATCH", status_path, body={"status": "Reviewed"}, token=self.ctx.token("E2")
            ),
            403,
        )
        self.report.expect(
            "an unknown status is rejected (422)",
            self.api.request("PATCH", status_path, body={"status": "Hired"}, token=employer.token),
            422,
        )
        self.report.expect(
            "an unknown application is not found (404)",
            self.api.request(
                "PATCH",
                f"/api/applications/{UNKNOWN_ID}/status",
                body={"status": "Reviewed"},
                token=employer.token,
            ),
            404,
        )
        reviewed = self.report.expect(
            "the employer marks the application as Reviewed (200)",
            self.api.request(
                "PATCH", status_path, body={"status": "Reviewed"}, token=employer.token
            ),
            200,
        )
        self.report.check(
            "the updated application is returned",
            (reviewed or {}).get("status") == "Reviewed",
            reviewed,
        )
        own = self.api.request("GET", "/api/me/applications", token=candidate.token).json()
        self.report.check(
            "the candidate sees the updated status",
            ids(own) == [application["id"]] and first_item(own).get("status") == "Reviewed",
            own,
        )

    def closing(self) -> None:
        self.report.section("Closing jobs")
        j1, j2, j3 = (self.ctx.jobs[key] for key in ("J1", "J2", "J3"))
        employer, candidate = self.ctx.accounts["E1"], self.ctx.accounts["C"]  # C applied to J1
        closed = self.report.expect(
            "the owner closes a job (200)",
            self.api.request(
                "PATCH", f"/api/jobs/{j2['id']}", body={"status": "Closed"}, token=employer.token
            ),
            200,
        )
        self.report.check("the job is Closed", (closed or {}).get("status") == "Closed", closed)
        page = self.search()
        self.report.check(
            "a closed job is excluded from public search", ids(page) == [j3["id"], j1["id"]], page
        )
        self.report.expect(
            "a closed job's details are not public (404)",
            self.api.request("GET", f"/api/jobs/{j2['id']}"),
            404,
        )
        own = self.api.request("GET", "/api/employer/jobs", token=employer.token).json()
        statuses = {item.get("id"): item.get("status") for item in items(own)}
        self.report.check(
            "the employer listing still includes the closed job",
            statuses.get(j2["id"]) == "Closed",
            own,
        )

        self.report.expect(
            "the owner closes the job that has applications (200)",
            self.api.request(
                "PATCH", f"/api/jobs/{j1['id']}", body={"status": "Closed"}, token=employer.token
            ),
            200,
        )
        # job.closed reaches the Applications service asynchronously. The candidate's list shows
        # the job status that service knows, so wait for it before expecting the 409.
        latest: list[Any] = [None]

        def closure_replicated() -> bool:
            latest[0] = self.api.request(
                "GET", "/api/me/applications", token=candidate.token
            ).json()
            return first_item(latest[0]).get("job_status") == "Closed"

        self.wait.until(closure_replicated, timeout=REPLICATION_TIMEOUT)
        mine = latest[0]
        self.report.check(
            "the closure reaches the Applications service",
            first_item(mine).get("job_status") == "Closed",
            mine,
        )
        application = self.ctx.applications["A1"]
        applicants = self.api.request(
            "GET", f"/api/jobs/{j1['id']}/applications", token=employer.token
        ).json()
        self.report.check(
            "existing applications remain stored after closing the job",
            ids(mine) == [application["id"]]
            and first_item(mine).get("status") == "Reviewed"
            and ids(applicants) == [application["id"]],
            (mine, applicants),
        )
        rejected = self.report.expect(
            "a closed job no longer accepts applications (409)",
            self.api.request(
                "POST",
                f"/api/jobs/{j1['id']}/applications",
                body={"cover_letter": COVER_LETTER},
                token=self.ctx.token("C2"),
            ),
            409,
        )
        self.report.check(
            "the conflict is reported as job_closed",
            isinstance(rejected, dict) and rejected.get("code") == "job_closed",
            rejected,
        )

    def persistence(self, how: str) -> None:
        self.report.section(f"Persistence across a backend {how}")
        if how == "restart":
            self.compose("restart", *BACKEND_SERVICES)
        else:
            self.compose("up", "-d", "--force-recreate", "--wait")
        self.require_health(200, f"the system is healthy again after the {how}")
        for name in self.ctx.accounts:
            self.login(name)  # tokens need not survive a restart; later sections reuse these
        application = self.ctx.applications["A1"]
        mine = self.api.request("GET", "/api/me/applications", token=self.ctx.token("C")).json()
        self.report.check(
            "the application and its status are still stored",
            ids(mine) == [application["id"]] and first_item(mine).get("status") == "Reviewed",
            mine,
        )
        own = self.api.request("GET", "/api/employer/jobs", token=self.ctx.token("E1")).json()
        self.report.check(
            "the employer's jobs are still stored",
            set(ids(own)) >= {job["id"] for job in self.ctx.jobs.values()},
            own,
        )
        j3 = self.ctx.jobs["J3"]
        self.report.expect(
            "published jobs are still public", self.api.request("GET", f"/api/jobs/{j3['id']}"), 200
        )

    def outage(self, service: str) -> None:
        database = DATABASES[service]
        self.report.section(f"Outage of {database}")
        probes: dict[str, Callable[[], HttpResponse]] = {
            "identity": lambda: self.api.request(
                "POST",
                "/api/auth/login",
                body={"email": self.ctx.accounts["C"].email, "password": PASSWORD},
            ),
            "jobs": lambda: self.api.request("GET", "/api/jobs", params={"q": self.ctx.tag}),
            "applications": lambda: self.api.request(
                "GET", "/api/me/applications", token=self.ctx.token("C")
            ),
        }
        probe = probes[service]

        def database_unavailable(response: HttpResponse) -> bool:
            # "unavailable" comes from the service itself; the gateway reports "unknown" when it
            # cannot reach the service at all, which is not the condition under test.
            return self.service_entries(response).get(service, {}).get("database") == "unavailable"

        with self.stopped(database):
            response = self.require_health(
                503,
                f"GET /api/health returns 503 while {database} is stopped",
                timeout=60,
                until=database_unavailable,
            )
            entries = self.service_entries(response)
            self.report.check(
                f"the {service} service is reachable and reports its database as unavailable",
                entries.get(service, {}).get("status") == "unavailable"
                and database_unavailable(response),
                response.body[:500],
            )
            self.report.check(
                "the other services stay operational",
                all(
                    entries.get(name, {}).get("status") == "ok"
                    for name in DATABASES
                    if name != service
                ),
                response.body[:500],
            )
            self.report.expect(f"{service} requests fail with 503 meanwhile", probe(), 503)
        self.require_health(
            200, f"GET /api/health returns 200 again after {database} restarts", timeout=120
        )
        self.report.expect(f"{service} requests succeed again", probe(), 200)

    @contextmanager
    def stopped(self, database: str) -> Iterator[None]:
        self.compose("stop", database)
        try:
            yield
        finally:
            self.compose("start", database)

    def after_outages(self) -> None:
        self.report.section("Operations after the outages")
        employer, other = self.ctx.accounts["E1"], self.ctx.accounts["C2"]
        payload = self.job_payload("Platform Engineer", "Acme", "Porto", "Remote", "Full-time")
        job = self.report.expect(
            "the employer publishes another job (201)",
            self.api.request("POST", "/api/jobs", body=payload, token=employer.token),
            201,
        )
        # After an outage the outbox relay may still be backing off (at most 30 s) before it
        # publishes job.created; the application is accepted once the event has arrived.
        self.report.expect(
            "events flow again: a candidate applies for it (201)",
            self.apply_once_job_is_known(
                (job or {}).get("id"), {"cover_letter": COVER_LETTER}, other.token
            ),
            201,
        )
        data = self.search()
        self.report.check(
            "data from before the outages is intact",
            {self.ctx.jobs["J3"]["id"], job["id"]} <= set(ids(data)),
            data,
        )


# --- Entry point --------------------------------------------------------------------------------


def parse_arguments(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="End-to-end smoke test of a running JobBoard system."
    )
    parser.add_argument(
        "--gateway-url", default="http://localhost:8000", help="API gateway base URL"
    )
    parser.add_argument("--frontend-url", default="http://localhost:3000", help="frontend base URL")
    parser.add_argument(
        "--restart", action="store_true", help="also restart the backend containers"
    )
    parser.add_argument(
        "--recreate", action="store_true", help="also recreate all containers (volumes are kept)"
    )
    parser.add_argument(
        "--outage", action="store_true", help="also stop and restart each database in turn"
    )
    parser.add_argument(
        "--compose",
        default="docker compose",
        help='command for Compose (default: "docker compose")',
    )
    parser.add_argument(
        "--wait", type=float, default=120.0, help="seconds to wait for the system to become healthy"
    )
    return parser.parse_args(argv)


def run(
    argv: Sequence[str] | None = None,
    *,
    transport: Transport | None = None,
    compose: Callable[..., None] | None = None,
    out: TextIO = sys.stdout,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> int:
    options = parse_arguments(argv)
    send = transport or urllib_transport(timeout=15)
    report = Report(out)
    test = SmokeTest(
        Client(options.gateway_url, send),
        Client(options.frontend_url, send),
        report,
        Waiter(options.wait, sleep=sleep, clock=clock),
        compose or Compose(shlex.split(options.compose), timeout=options.wait + COMPOSE_GRACE),
    )
    print(f"JobBoard smoke test (run tag {test.ctx.tag})", file=out)
    try:
        test.platform()
        test.accounts()
        test.job_management()
        test.public_search()
        test.applications()
        test.closing()
        if options.restart:
            test.persistence("restart")
        if options.recreate:
            test.persistence("recreation")
        if options.outage:
            for service in DATABASES:
                test.outage(service)
            test.after_outages()
    except CheckFailedError as error:
        print(f"\nFAILED after {report.passed} passed checks: {error}", file=out)
        return 1
    except UnreachableError as error:
        print(f"\nFAILED after {report.passed} passed checks: cannot reach {error}", file=out)
        return 1
    except (subprocess.SubprocessError, OSError) as error:  # failed, timed out or not found
        print(f"\nFAILED after {report.passed} passed checks: Docker Compose: {error}", file=out)
        return 1
    except (KeyError, TypeError, AttributeError) as error:
        print(
            f"\nFAILED after {report.passed} passed checks: unexpected response ({error!r})",
            file=out,
        )
        return 1
    print(f"\nAll {report.passed} checks passed.", file=out)
    return 0


if __name__ == "__main__":
    sys.exit(run())
