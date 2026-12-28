"""Opt-in contract test against the external evaluator's disposable PostgreSQL."""

import os
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from identity.initialize import initialize
from main import app
from shared.database import connect


@pytest.mark.skipif(
    os.getenv("JOBBOARD_TEST_POSTGRES") != "1", reason="Deferred to external evaluation"
)
def test_postgres_account_constraints_and_expiry():
    initialize()
    initialize()
    email = f"candidate-{uuid4().hex}@example.test"
    credentials = {"email": email, "password": "account test password"}
    body = credentials | {"role": "Employer"}
    with TestClient(app) as client:
        try:

            def create(address):
                return client.post("/api/auth/register", json=body | {"email": address})

            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(create, [email, email.upper()]))
            assert sorted(r.status_code for r in results) == [201, 409]
            user = next(r.json() for r in results if r.status_code == 201)
            response = client.post("/api/auth/login", json=credentials)
            assert response.status_code == 200
            token = response.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}
            assert client.get("/api/auth/me", headers=headers).json() == user
            with connect() as db:
                db.execute(
                    "UPDATE access_tokens SET expires_at = now() WHERE digest = %s",
                    (sha256(token.encode()).digest(),),
                )
            assert client.get("/api/auth/me", headers=headers).status_code == 401
        finally:
            with connect() as db:
                db.execute("DELETE FROM users WHERE email = %s", (email,))
