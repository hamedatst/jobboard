"""Tests of the shared JSON error handlers (shared.errors)."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field
from sqlalchemy.exc import OperationalError

from shared.errors import (
    INTERNAL_ERROR_MESSAGE,
    SERVICE_UNAVAILABLE_MESSAGE,
    ApplicationError,
    AuthenticationError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    register_error_handlers,
)


class Payload(BaseModel):
    name: str = Field(min_length=3)


def build_app() -> FastAPI:
    app = FastAPI()
    register_error_handlers(app)
    errors: dict[str, Exception] = {
        "unauthenticated": AuthenticationError(),
        "forbidden": PermissionDeniedError("Only employers can do this."),
        "missing": NotFoundError(),
        "duplicate": ConflictError("Already exists."),
        "database": OperationalError("SELECT 1", {}, Exception("password=hunter2 host=db")),
        "bug": RuntimeError("internal detail: /srv/secret.txt"),
    }

    @app.get("/raise/{kind}")
    def raise_error(kind: str) -> None:
        raise errors[kind]

    @app.post("/echo")
    def echo(payload: Payload) -> Payload:
        return payload

    return app


@pytest.fixture
def client() -> TestClient:
    return TestClient(build_app(), raise_server_exceptions=False)


@pytest.mark.parametrize(
    ("kind", "status", "detail"),
    [
        ("unauthenticated", 401, AuthenticationError.default_message),
        ("forbidden", 403, "Only employers can do this."),
        ("missing", 404, NotFoundError.default_message),
        ("duplicate", 409, "Already exists."),
        ("database", 503, SERVICE_UNAVAILABLE_MESSAGE),
        ("bug", 500, INTERNAL_ERROR_MESSAGE),
    ],
)
def test_errors_map_to_status_and_safe_json_detail(
    client: TestClient, kind: str, status: int, detail: str
) -> None:
    response = client.get(f"/raise/{kind}")

    assert response.status_code == status
    assert response.json() == {"detail": detail}
    for leaked in ("hunter2", "/srv/secret.txt", "Traceback"):
        assert leaked not in response.text


def test_authentication_errors_announce_the_bearer_scheme(client: TestClient) -> None:
    response = client.get("/raise/unauthenticated")

    assert response.headers["www-authenticate"] == "Bearer"


def test_application_error_without_message_uses_the_class_default() -> None:
    assert ApplicationError().message == ApplicationError.default_message


def test_validation_errors_list_fields_without_echoing_input(client: TestClient) -> None:
    response = client.post("/echo", json={"name": "ab"})

    assert response.status_code == 422
    assert response.json() == {
        "detail": [
            {
                "loc": ["body", "name"],
                "msg": "String should have at least 3 characters",
                "type": "string_too_short",
            }
        ]
    }


def test_custom_validator_messages_are_returned_without_prefix() -> None:
    from pydantic import field_validator

    class Strict(BaseModel):
        code: str

        @field_validator("code")
        @classmethod
        def must_be_upper(cls, value: str) -> str:
            if not value.isupper():
                raise ValueError("Use capital letters only.")
            return value

    app = FastAPI()
    register_error_handlers(app)

    @app.post("/strict")
    def strict(payload: Strict) -> Strict:
        return payload

    response = TestClient(app).post("/strict", json={"code": "abc"})

    assert response.json()["detail"][0]["msg"] == "Use capital letters only."
