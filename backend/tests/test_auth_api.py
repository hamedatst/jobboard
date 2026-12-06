import unittest
from unittest.mock import patch

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from test_accounts import MemoryUsers

from app.api.auth import for_role
from app.data.database import DatabaseUnavailable
from app.main import app
from app.services.accounts import Accounts, Role
from app.services.security import TOKEN_LIFETIME


class AuthApiTests(unittest.TestCase):
    def setUp(self):
        self.accounts = Accounts(MemoryUsers())
        self.enterContext(patch("app.api.auth.accounts", self.accounts))
        self.client = self.enterContext(TestClient(app))
        self.body = {
            "email": "Person@example.test",
            "password": "secret12",
            "role": "Employer",
        }

    def test_registration_login_and_identity(self):
        response = self.client.post("/api/auth/register", json=self.body)
        self.assertEqual(response.status_code, 201)
        user = {"id": 1, "email": "person@example.test", "role": "Employer"}
        self.assertEqual(response.json(), user)
        self.body["email"] = self.body["email"].upper()
        self.assertEqual(
            self.client.post("/api/auth/register", json=self.body).status_code, 409
        )
        del self.body["role"]
        login = self.client.post("/api/auth/login", json=self.body)
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.headers["cache-control"], "no-store")
        self.assertEqual(login.json()["expires_in"], TOKEN_LIFETIME)
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        response = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), user)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 404)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).json(), user)

    def test_validation_does_not_echo_inputs(self):
        for change in [
            {"email": "invalid"},
            {"email": "Name <a@example.test>"},
            {"password": "short"},
            {"password": 12345678},
            {"role": None},
            {"role": "admin"},
            {"role": ["Employer", "Candidate"]},
            {"id": 5},
        ]:
            with self.subTest(change=change):
                response = self.client.post(
                    "/api/auth/register", json=self.body | change
                )
                self.assertEqual(response.status_code, 422)
                self.assertEqual(response.json(), {"detail": "Invalid request data."})
        self.assertFalse(self.accounts.users.records)
        self.assertEqual(
            self.client.post("/api/auth/login", json=self.body).status_code, 422
        )

    def test_authentication_and_role_authorization(self):
        # Exercise the real permission dependency without adding production endpoints.
        protected = FastAPI()

        @protected.get("/employer", dependencies=[Depends(for_role(Role.EMPLOYER))])
        def employer_only():
            return {"ok": True}

        client = self.enterContext(TestClient(protected))
        self.assertEqual(client.get("/employer").status_code, 401)
        for role, expected in [(Role.EMPLOYER, 200), (Role.CANDIDATE, 403)]:
            email = f"{role}@example.test"
            self.accounts.register(email, "password", role)
            token = self.accounts.login(email, "password")
            response = client.get(
                "/employer", headers={"Authorization": f"Bearer {token}"}
            )
            self.assertEqual(response.status_code, expected)

    def test_missing_invalid_and_expired_tokens(self):
        for auth in ["", "Basic abc", "Bearer", "Bearer bad-token"]:
            response = self.client.get("/api/auth/me", headers={"Authorization": auth})
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.headers["www-authenticate"], "Bearer")
        with patch(
            "app.services.security.time.monotonic", return_value=-TOKEN_LIFETIME
        ):
            token = self.accounts.tokens.issue(1)
        self.accounts.register(self.body["email"], self.body["password"], Role.EMPLOYER)
        response = self.client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {token}"}
        )
        self.assertEqual(response.status_code, 401)

    def test_invalid_credentials_and_database_errors_are_safe(self):
        self.client.post("/api/auth/register", json=self.body)
        for email in [self.body["email"], "unknown@example.test"]:
            response = self.client.post(
                "/api/auth/login", json={"email": email, "password": "wrong"}
            )
            self.assertEqual(response.status_code, 401)
            self.assertEqual(
                response.json(), {"detail": "Incorrect email or password."}
            )
        with patch.object(
            self.accounts.users, "create", side_effect=DatabaseUnavailable("private")
        ):
            response = self.client.post("/api/auth/register", json=self.body)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private", response.text)
