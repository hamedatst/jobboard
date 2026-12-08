from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient
from test_jobs import CANDIDATE, NOW, OTHER, OWNER, POSTING

from app.api.auth import current_user
from app.applications import (
    Applicant,
    Application,
    CandidateApplication,
    CandidatePage,
    Submission,
)
from app.data import applications
from app.data.database import DatabaseUnavailable
from app.jobs import Pagination
from app.main import app

JOB = f"/api/jobs/{POSTING.id}/applications"
MINE = "/api/me/applications"
REVIEW = "/api/applications/9/status"
LETTER = {"cover_letter": "My experience includes managing a development team."}
BODY = LETTER | {"resume_url": "https://example.test/a%20resume?q=1#cv"}
CHANGE = {"status": "Reviewed"}
ENTRY = Application(
    **BODY,
    id=9,
    candidate_id=CANDIDATE.id,
    job_id=POSTING.id,
    status="Submitted",
    created_at=NOW,
    updated_at=NOW,
)


class ApplicationTests(TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))
        self.store = self.enterContext(
            patch("app.services.applications.applications", autospec=True)
        )
        self.find = self.enterContext(
            patch("app.services.jobs.jobs.find", return_value=POSTING)
        )
        self.enterContext(patch.dict(app.dependency_overrides, {}))
        self.store.insert_if_published.return_value = ("Published", ENTRY)
        self.store.employer_for.return_value = OWNER.id

    def sign_in(self, user):
        app.dependency_overrides[current_user] = lambda: user

    def test_requires_authentication_and_correct_role_before_storage(self):
        for method, path, body, wrong_role in [
            ("POST", JOB, BODY, OWNER),
            ("GET", MINE, None, OWNER),
            ("GET", JOB, None, CANDIDATE),
            ("PATCH", REVIEW, CHANGE, CANDIDATE),
        ]:
            with self.subTest(path=path, method=method):
                app.dependency_overrides.pop(current_user, None)
                for headers in [{}, {"Authorization": "Bearer invalid"}]:
                    response = self.client.request(
                        method, path, json=body, headers=headers
                    )
                    self.assertEqual(response.status_code, 401)
                self.sign_in(wrong_role)
                self.assertEqual(
                    self.client.request(method, path, json=body).status_code, 403
                )
        self.assertFalse(self.store.mock_calls)
        self.find.assert_not_called()

    def test_submit_with_authenticated_candidate_id(self):
        self.sign_in(CANDIDATE)
        response = self.client.post(JOB, json=BODY)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json(), ENTRY.model_dump(mode="json"))
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.store.insert_if_published.assert_called_once_with(
            POSTING.id, CANDIDATE.id, Submission(**BODY)
        )

    def test_invalid_letter_url_or_protected_fields(self):
        self.sign_in(CANDIDATE)
        invalid = [
            {},
            *[
                BODY | {key: value}
                for key, value in {
                    "id": 77,
                    "job_id": 8,
                    "candidate_id": 2,
                    "status": "Reviewed",
                    "created_at": "yesterday",
                    "file": "resume.pdf",
                }.items()
            ],
        ]
        invalid.extend(
            BODY | {"cover_letter": value}
            for value in [
                None,
                1,
                " " * 20,
                " x" + "x" * 18,
                "x" * 1001,
                "x" * 20 + "\0",
            ]
        )
        invalid.extend(
            BODY | {"resume_url": value}
            for value in [
                "",
                42,
                "resume.pdf",
                "//example.test",
                "https:",
                "http:///bad",
                "mailto:a@b.test",
                "javascript:alert(1)",
                "ftp://example.test",
                "https://a b",
                "https://.",
                "https://bad..test",
                "https://example.test/a<b>",
                "http://host:99999/",
                "https://example.test/invalid%2",
                "https://example.test/\\foo",
            ]
        )
        for body in invalid:
            with self.subTest(body=body):
                response = self.client.post(JOB, json=body)
                self.assertEqual(response.status_code, 422)
                self.assertNotIn(LETTER["cover_letter"], response.text)
        self.store.insert_if_published.assert_not_called()

    def test_boundaries_and_optional_url(self):
        self.sign_in(CANDIDATE)
        for size in [20, 1000]:
            for optional in [
                {},
                {"resume_url": None},
                {"resume_url": "http://example.test"},
            ]:
                letter = "😀" * size
                body = {"cover_letter": "  " + letter + "  "} | optional
                self.assertEqual(self.client.post(JOB, json=body).status_code, 201)
                submission = self.store.insert_if_published.call_args.args[2]
                self.assertEqual(submission.cover_letter, letter)
                self.assertEqual(submission.resume_url, optional.get("resume_url"))

    def test_missing_closed_and_duplicate(self):
        self.sign_in(CANDIDATE)
        for status, expected, detail in [
            (None, 404, "Job not found."),
            ("Closed", 409, "job_closed"),
            ("Published", 409, "already_applied"),
        ]:
            self.store.insert_if_published.return_value = (status, None)
            response = self.client.post(JOB, json=BODY)
            self.assertEqual(response.status_code, expected)
            self.assertEqual(response.json()["detail"], detail)

    def test_candidate_list_is_scoped_to_session_even_with_forged_filter(self):
        self.sign_in(CANDIDATE)
        item = CandidateApplication(**ENTRY.model_dump(), job_title=POSTING.title)
        page = CandidatePage(items=[item], total=2, page=2, page_size=1)
        self.store.for_candidate.return_value = page
        response = self.client.get(MINE + "?candidate_id=99&page=2&page_size=1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), page.model_dump(mode="json"))
        self.store.for_candidate.assert_called_once_with(
            CANDIDATE.id, Pagination(page=2, page_size=1)
        )

    def test_invalid_pagination(self):
        for user, path in [(CANDIDATE, MINE), (OWNER, JOB)]:
            self.sign_in(user)
            for query in ["page=0", "page_size=-1", "page=abc", "page_size=2.3"]:
                self.assertEqual(self.client.get(path + "?" + query).status_code, 422)
        self.assertFalse(self.store.mock_calls)

    def test_only_job_owner_can_read_or_update(self):
        self.sign_in(OTHER)
        self.assertEqual(self.client.get(JOB).status_code, 403)
        self.assertEqual(self.client.patch(REVIEW, json=CHANGE).status_code, 403)
        self.find.return_value = None
        self.store.employer_for.return_value = None
        self.assertEqual(self.client.get(JOB).status_code, 404)
        self.assertEqual(self.client.patch(REVIEW, json=CHANGE).status_code, 404)
        self.store.for_job.assert_not_called()
        self.store.update_status.assert_not_called()

    def test_owner_can_list_applicants_for_published_and_closed_jobs(self):
        self.sign_in(OWNER)
        item = Applicant(**ENTRY.model_dump(), candidate_email=CANDIDATE.email)
        self.store.for_job.return_value = ([item], 1)
        for status in ["Published", "Closed"]:
            self.find.return_value = POSTING.model_copy(update={"status": status})
            response = self.client.get(JOB)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                response.json(),
                {
                    "page": 1,
                    "page_size": 10,
                    "total": 1,
                    "job_title": POSTING.title,
                    "items": [item.model_dump(mode="json")],
                },
            )
            self.store.for_job.assert_called_with(POSTING.id, OWNER.id, Pagination())

    def test_status_changes_are_owner_scoped(self):
        self.sign_in(OWNER)
        for status in ["Reviewed", "Rejected", "Submitted"]:
            changed = ENTRY.model_copy(update={"status": status})
            self.store.update_status.return_value = changed
            response = self.client.patch(REVIEW, json={"status": status})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), changed.model_dump(mode="json"))
            self.store.update_status.assert_called_with(ENTRY.id, OWNER.id, status)
        self.store.update_status.return_value = None
        self.assertEqual(self.client.patch(REVIEW, json=CHANGE).status_code, 404)

    def test_status_is_the_only_editable_field(self):
        self.sign_in(OWNER)
        for body in [
            {},
            {"status": "Accepted"},
            {"status": None},
            CHANGE | BODY,
            CHANGE | {"candidate_id": 6},
        ]:
            self.assertEqual(self.client.patch(REVIEW, json=body).status_code, 422)
        self.assertFalse(self.store.mock_calls)

    def test_storage_errors_are_safe(self):
        self.sign_in(CANDIDATE)
        self.store.insert_if_published.side_effect = DatabaseUnavailable("private")
        response = self.client.post(JOB, json=BODY)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private", response.text)


class ApplicationStorageTests(TestCase):
    @patch("app.data.applications.connection")
    def test_insert_maps_row_missing_job_duplicate_and_closure(self, connect):
        db = connect.return_value.__enter__.return_value
        execute = db.cursor.return_value.__enter__.return_value.execute
        for row, expected in [
            (None, (None, None)),
            ({"job_status": "Closed", "id": None}, ("Closed", None)),
            ({"job_status": "Published", "id": None}, ("Published", None)),
            ({"job_status": "Published", **ENTRY.model_dump()}, ("Published", ENTRY)),
        ]:
            execute.return_value.fetchone.return_value = row
            self.assertEqual(
                applications.insert_if_published(
                    POSTING.id, CANDIDATE.id, Submission(**BODY)
                ),
                expected,
            )
            self.assertEqual(
                execute.call_args.args[1],
                (POSTING.id, CANDIDATE.id, ENTRY.cover_letter, ENTRY.resume_url),
            )

    @patch("app.data.pagination.connection")
    def test_scoped_pages_bind_identity_and_keep_totals_on_empty_pages(self, connect):
        db = connect.return_value.__enter__.return_value
        execute = db.cursor.return_value.__enter__.return_value.execute
        execute.return_value.fetchall.return_value = [
            {**ENTRY.model_dump(), "job_title": POSTING.title, "total": 3}
        ]
        page = applications.for_candidate(CANDIDATE.id, Pagination(page=2, page_size=2))
        self.assertEqual(execute.call_args.args[1], [CANDIDATE.id, 2, 2])
        self.assertEqual(page.total, 3)
        self.assertEqual(page.items[0].job_title, POSTING.title)
        self.assertNotIn("total", page.items[0].model_dump())

        execute.return_value.fetchall.return_value = [
            {**ENTRY.model_dump(), "candidate_email": CANDIDATE.email, "total": 1}
        ]
        items, total = applications.for_job(POSTING.id, OWNER.id, Pagination())
        self.assertEqual(execute.call_args.args[1], [POSTING.id, OWNER.id, 10, 0])
        self.assertEqual(total, 1)
        self.assertEqual(items[0].candidate_email, CANDIDATE.email)

        execute.return_value.fetchall.return_value = [{"id": None, "total": 1}]
        items, total = applications.for_job(POSTING.id, OWNER.id, Pagination(page=3))
        self.assertEqual(execute.call_args.args[1], [POSTING.id, OWNER.id, 10, 20])
        self.assertEqual((items, total), ([], 1))

    @patch("app.data.applications.connection")
    def test_status_query_binds_owner_and_returns_updated_record(self, connect):
        db = connect.return_value.__enter__.return_value
        db.execute.return_value.fetchone.return_value = (OWNER.id,)
        self.assertEqual(applications.employer_for(ENTRY.id), OWNER.id)
        self.assertEqual(db.execute.call_args.args[1], (ENTRY.id,))
        execute = db.cursor.return_value.__enter__.return_value.execute
        changed = ENTRY.model_copy(update=CHANGE)
        execute.return_value.fetchone.return_value = changed.model_dump()
        self.assertEqual(
            applications.update_status(ENTRY.id, OWNER.id, "Reviewed"), changed
        )
        self.assertEqual(execute.call_args.args[1], ("Reviewed", ENTRY.id, OWNER.id))
