"""Check the real FastAPI permission dependencies with isolated storage."""

from unittest import TestCase
from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient
from test_jobs import CANDIDATE, FIELDS, OTHER, OWNER, POSTING

from app.data.users import PostgresUsers
from app.main import app
from app.services.accounts import Accounts
from app.services.security import TOKEN_LIFETIME

APPLICATIONS = f"/api/jobs/{POSTING.id}/applications"
REVIEW = "/api/applications/42/status"
LETTER = {"cover_letter": "My background is in public sector engineering."}
CHANGE = {"status": "Reviewed"}
OWNER_ROUTES = [
    ("PATCH", f"/api/jobs/{POSTING.id}", {"status": "Closed"}),
    ("GET", APPLICATIONS, None),
    ("PATCH", REVIEW, CHANGE),
]
EMPLOYER_ROUTES = [
    ("GET", "/api/employer/jobs", None),
    ("POST", "/api/jobs", FIELDS),
    *OWNER_ROUTES,
]
CANDIDATE_ROUTES = [
    ("POST", APPLICATIONS, LETTER),
    ("GET", "/api/me/applications", None),
]
PROTECTED = [("GET", "/api/auth/me", None), *EMPLOYER_ROUTES, *CANDIDATE_ROUTES]


class AccessTests(TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app))
        self.accounts = Accounts(PostgresUsers())
        self.enterContext(patch("app.api.auth.accounts", self.accounts))
        self.connect = self.enterContext(patch("app.data.database.psycopg.connect"))
        self.db = self.connect.return_value.__enter__.return_value

    def headers(self, user):
        token = self.accounts.tokens.issue(user.id)
        return {"Authorization": f"Bearer {token}"}

    def identity(self, user):
        self.db.execute.return_value.fetchone.return_value = (
            user.id,
            user.email,
            user.role.value,
        )

    def check_routes(self, routes, headers, expected):
        for method, path, body in routes:
            with self.subTest(method=method, path=path, expected=expected):
                response = self.client.request(method, path, json=body, headers=headers)
                self.assertEqual(response.status_code, expected)
                self.assertEqual(response.headers["content-type"], "application/json")
                if expected == 401:
                    self.assertEqual(response.headers["www-authenticate"], "Bearer")
                if expected == 503:
                    self.assertEqual(
                        response.json(), {"detail": "Service temporarily unavailable."}
                    )

    def test_bad_or_expired_token_stops_every_protected_operation_before_storage(self):
        with patch("app.services.security.time.monotonic", return_value=0):
            expired = self.headers(OWNER)
        with patch("app.services.security.time.monotonic", return_value=TOKEN_LIFETIME):
            for headers in [{}, {"Authorization": "Bearer unknown"}, expired]:
                self.check_routes(PROTECTED, headers, 401)
        self.connect.assert_not_called()

    def test_permissions_use_the_persisted_role_on_each_request(self):
        for user, routes in [(CANDIDATE, EMPLOYER_ROUTES), (OWNER, CANDIDATE_ROUTES)]:
            self.identity(user)
            self.check_routes(routes, self.headers(user), 403)
        # One identity read per request, no access to job or application rows.
        self.assertEqual(
            self.connect.call_count, len(EMPLOYER_ROUTES) + len(CANDIDATE_ROUTES)
        )
        self.db.cursor.assert_not_called()

    def test_another_employer_cannot_read_or_change_owned_resources(self):
        self.identity(OTHER)
        with (
            patch("app.data.jobs.find", return_value=POSTING),
            patch("app.data.applications.employer_for", return_value=OWNER.id),
            patch("app.data.applications.for_job") as private,
            patch("app.data.applications.update_status") as review,
            patch("app.data.jobs.update") as edit,
        ):
            self.check_routes(OWNER_ROUTES, self.headers(OTHER), 403)
            private.assert_not_called()
            review.assert_not_called()
            edit.assert_not_called()

    def test_database_failure_and_recovery_with_the_same_token(self):
        headers = self.headers(OWNER)
        self.connect.side_effect = psycopg.OperationalError(
            "private connection details"
        )
        self.check_routes(PROTECTED, headers, 503)
        self.check_routes(
            [
                ("GET", "/api/jobs", None),
                ("GET", f"/api/jobs/{POSTING.id}", None),
                (
                    "POST",
                    "/api/auth/login",
                    {"email": OWNER.email, "password": "unavailable"},
                ),
            ],
            {},
            503,
        )
        self.connect.side_effect = None
        self.identity(OWNER)
        cursor = self.db.cursor.return_value.__enter__.return_value
        cursor.execute.return_value.fetchall.return_value = [
            POSTING.model_dump() | {"total": 1}
        ]
        response = self.client.get("/api/employer/jobs", headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["items"], [POSTING.model_dump(mode="json")])
        self.assertEqual(cursor.execute.call_args.args[1], [OWNER.id, 10, 0])

    def test_malformed_bodies_never_echo_private_input(self):
        for payload in [
            b'{"password":"secret-in-body",',
            b'["secret-in-body"]',
            b"null",
        ]:
            response = self.client.post(
                "/api/auth/login",
                content=payload,
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("secret-in-body", response.text)
        self.connect.assert_not_called()
