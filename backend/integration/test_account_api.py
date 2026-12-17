"""Live gateway contract checks for an externally started, disposable stack."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import httpx
import pytest


@pytest.mark.parametrize("role", ["Candidate", "Employer"])
def test_account_contract(role, gateway_url):
    email = f"accounts-{uuid4().hex}@example.test"
    password = uuid4().hex
    start = Barrier(2)
    with httpx.Client(base_url=gateway_url, timeout=10, trust_env=False) as client:

        def register(address):
            start.wait(timeout=10)
            return client.post(
                "/api/auth/register",
                json={
                    "email": address,
                    "password": password,
                    "role": role,
                },
            )

        with ThreadPoolExecutor(max_workers=2) as workers:
            responses = list(workers.map(register, [email, email.upper()]))
        assert sorted(response.status_code for response in responses) == [201, 409]
        user = next(
            response.json() for response in responses if response.status_code == 201
        )
        assert set(user) == {"id", "email", "role"}
        assert user["email"] == email and user["role"] == role

        invalid = client.post(
            "/api/auth/register",
            json={"email": email, "password": "short", "role": role},
        )
        assert invalid.status_code == 422 and "short" not in invalid.text
        denied = client.post(
            "/api/auth/login", json={"email": email, "password": "incorrect"}
        )
        assert denied.status_code == 401
        logged_in = client.post(
            "/api/auth/login", json={"email": email.upper(), "password": password}
        )
        assert logged_in.status_code == 200
        headers = {"Authorization": f"Bearer {logged_in.json()['access_token']}"}
        assert client.get("/api/auth/me", headers=headers).json() == user
        assert client.get("/api/auth/me").status_code == 401
        assert (
            client.get(
                "/api/auth/me", headers={"Authorization": "Bearer invalid"}
            ).status_code
            == 401
        )
        if role == "Candidate":
            assert client.post("/api/jobs", headers=headers).status_code == 403
        else:
            assert (
                client.get("/api/me/applications", headers=headers).status_code == 403
            )
