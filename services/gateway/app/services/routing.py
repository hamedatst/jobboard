import re
from dataclasses import dataclass

from app.core.config import GatewaySettings


@dataclass(frozen=True)
class UpstreamTarget:
    service_name: str
    base_url: str


_JOB_APPLICATIONS_PATTERN = re.compile(r"^/api/jobs/[^/]+/applications/?$")


def resolve_upstream(path: str, settings: GatewaySettings) -> UpstreamTarget | None:
    """Resolve an incoming /api path to the responsible business service.

    The gateway performs pure path-based routing and contains no business logic.
    """
    normalized = path if path.startswith("/") else f"/{path}"

    if normalized == "/api/auth" or normalized.startswith("/api/auth/"):
        return UpstreamTarget("identity", settings.identity_service_url.rstrip("/"))

    if (
        _JOB_APPLICATIONS_PATTERN.match(normalized)
        or normalized == "/api/me/applications"
        or normalized == "/api/me/applications/"
        or normalized == "/api/applications"
        or normalized.startswith("/api/applications/")
    ):
        return UpstreamTarget("applications", settings.applications_service_url.rstrip("/"))

    if (
        normalized == "/api/jobs"
        or normalized.startswith("/api/jobs/")
        or normalized == "/api/employer/jobs"
        or normalized.startswith("/api/employer/jobs/")
    ):
        return UpstreamTarget("jobs", settings.jobs_service_url.rstrip("/"))

    return None
