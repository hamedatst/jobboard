from datetime import UTC, datetime
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.api.auth import current_user
from app.jobs import Job, JobPage
from app.main import app
from app.services.accounts import Role, User

FIELDS = {
    "title": "Platform engineer",
    "company_name": "River Studio",
    "description": "Build and maintain the company's data platform.",
    "location": "Ferrara",
    "work_mode": "Hybrid",
    "employment_type": "Full-time",
}
OWNER = User(3, "owner@example.test", Role.EMPLOYER)
OTHER = User(4, "other@example.test", Role.EMPLOYER)
CANDIDATE = User(5, "applicant@example.test", Role.CANDIDATE)
NOW = datetime.now(UTC)
POSTING = Job(
    **FIELDS,
    id=7,
    employer_id=OWNER.id,
    status="Published",
    created_at=NOW,
    updated_at=NOW,
)


class JobTests(TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))
        self.store = self.enterContext(patch("app.services.jobs.jobs", autospec=True))
        self.store.find.return_value = POSTING
        self.store.insert.return_value = POSTING
        self.store.owned.return_value = JobPage(items=[POSTING], total=1)
        self.store.published.return_value = JobPage(items=[], total=0)
        self.enterContext(patch.dict(app.dependency_overrides, {}))

    def sign_in(self, user):
        app.dependency_overrides[current_user] = lambda: user

    def test_authentication_and_role(self):
        for expected in [401, 403]:
            if expected == 403:
                self.sign_in(CANDIDATE)
            responses = [
                self.client.post("/api/jobs", json=FIELDS),
                self.client.patch("/api/jobs/7", json={"status": "Closed"}),
                self.client.get("/api/employer/jobs"),
            ]
            self.assertEqual([r.status_code for r in responses], [expected] * 3)
        self.assertFalse(self.store.mock_calls)

    def test_owner_is_taken_from_session_and_checked_on_each_update(self):
        self.sign_in(OWNER)
        response = self.client.post("/api/jobs", json=FIELDS)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), POSTING.model_dump(mode="json"))
        self.assertEqual(self.store.insert.call_args.args[0], OWNER.id)
        self.assertEqual(self.client.get("/api/employer/jobs").status_code, 200)
        self.assertEqual(self.store.owned.call_args.args[0], OWNER.id)
        self.sign_in(OTHER)
        for body in [{"title": "New title"}, {"status": "Closed"}]:
            self.assertEqual(
                self.client.patch("/api/jobs/7", json=body).status_code, 403
            )
        self.store.update.assert_not_called()
        self.sign_in(OWNER)
        self.store.update.return_value = POSTING.model_copy(update={"status": "Closed"})
        response = self.client.patch("/api/jobs/7", json={"status": "Closed"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "Closed")
        job_id, owner_id, changes = self.store.update.call_args.args
        self.assertEqual((job_id, owner_id), (POSTING.id, OWNER.id))
        self.assertEqual(changes.model_dump(exclude_unset=True), {"status": "Closed"})

    def test_field_boundaries_and_whitespace(self):
        self.sign_in(OWNER)
        for name, low, high in [
            ("title", 3, 120),
            ("company_name", 2, 100),
            ("location", 2, 100),
            ("description", 30, 5000),
        ]:
            for size in [low - 1, low, high, high + 1]:
                with self.subTest(field=name, size=size):
                    value = "x" * size
                    response = self.client.post(
                        "/api/jobs", json=FIELDS | {name: value}
                    )
                    self.assertEqual(
                        response.status_code, 201 if low <= size <= high else 422
                    )
            for value in [None, " " * low, "x" * low + "\x00", 123]:
                self.assertEqual(
                    self.client.patch("/api/jobs/7", json={name: value}).status_code,
                    422,
                )

    def test_reject_incomplete_invalid_and_protected_fields(self):
        self.sign_in(OWNER)
        for name in FIELDS:
            incomplete = FIELDS.copy()
            del incomplete[name]
            self.assertEqual(
                self.client.post("/api/jobs", json=incomplete).status_code, 422
            )
        for fields in [
            {"employer_id": OTHER.id},
            {"id": 5},
            {"work_mode": "Office"},
            {"employment_type": "Unknown"},
            {"status": "Draft"},
            {"created_at": "today"},
        ]:
            self.assertEqual(
                self.client.post("/api/jobs", json=FIELDS | fields).status_code, 422
            )
            self.assertEqual(
                self.client.patch("/api/jobs/7", json=fields).status_code, 422
            )
        self.assertEqual(
            self.client.post(
                "/api/jobs", json=FIELDS | {"status": "Closed"}
            ).status_code,
            422,
        )
        self.assertEqual(self.client.patch("/api/jobs/7", json={}).status_code, 422)
        self.assertEqual(
            self.client.patch("/api/jobs/7", json={"status": None}).status_code, 422
        )
        self.assertFalse(self.store.mock_calls)

    def test_public_detail_and_missing_resources(self):
        self.assertEqual(
            self.client.get("/api/jobs/7").json(), POSTING.model_dump(mode="json")
        )
        self.store.find.return_value = POSTING.model_copy(update={"status": "Closed"})
        self.assertEqual(self.client.get("/api/jobs/7").status_code, 404)
        self.store.find.return_value = None
        self.sign_in(OWNER)
        self.assertEqual(
            self.client.patch("/api/jobs/404", json={"status": "Closed"}).status_code,
            404,
        )
        self.assertEqual(self.client.get("/api/jobs/404").status_code, 404)

    def test_search_and_pagination_parameters(self):
        self.assertEqual(
            self.client.get("/api/jobs").json(),
            {"page": 1, "page_size": 10, "total": 0, "items": []},
        )
        self.client.get(
            "/api/jobs?q=Stud&location=rome&work_mode=Hybrid&employment_type=Part-time&page=3&page_size=2"
        )
        search = self.store.published.call_args.args[0]
        self.assertEqual(
            search.model_dump(),
            {
                "q": "Stud",
                "location": "rome",
                "work_mode": "Hybrid",
                "employment_type": "Part-time",
                "page": 3,
                "page_size": 2,
            },
        )
        self.sign_in(OWNER)
        for path in ["/api/jobs", "/api/employer/jobs"]:
            for query in [
                "page=0",
                "page=-1",
                "page_size=0",
                "page_size=text",
                "page=1.5",
            ]:
                self.assertEqual(self.client.get(f"{path}?{query}").status_code, 422)
        for query in ["work_mode=remote", "employment_type=Contract", "location=%00"]:
            self.assertEqual(self.client.get(f"/api/jobs?{query}").status_code, 422)
