import pytest

from app.routing import APPLICATIONS, IDENTITY, JOBS, resolve_service


@pytest.mark.parametrize(
    ("path", "service"),
    [
        ("/api/auth/register", IDENTITY),
        ("/api/auth/login", IDENTITY),
        ("/api/auth/me", IDENTITY),
        ("/api/jobs", JOBS),
        ("/api/jobs/12", JOBS),
        ("/api/employer/jobs", JOBS),
        ("/api/jobs/12/applications", APPLICATIONS),
        ("/api/me/applications", APPLICATIONS),
        ("/api/applications/3/status", APPLICATIONS),
    ],
)
def test_every_srs_endpoint_is_routed_to_its_owning_service(path: str, service: str) -> None:
    assert resolve_service(path) == service


@pytest.mark.parametrize("path", ["/api", "/api/", "/api/unknown", "/api/jobsearch", "/health"])
def test_unknown_paths_are_not_routed(path: str) -> None:
    assert resolve_service(path) is None
