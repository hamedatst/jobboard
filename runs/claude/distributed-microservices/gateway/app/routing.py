"""Static route table mapping public ``/api`` paths to the responsible service.

Routing is purely path based; the gateway applies no business rules. More specific
patterns come first (``/api/jobs/{id}/applications`` belongs to the Applications service,
everything else under ``/api/jobs`` to the Jobs service).
"""

import re
from dataclasses import dataclass

IDENTITY = "identity"
JOBS = "jobs"
APPLICATIONS = "applications"


@dataclass(frozen=True)
class Route:
    pattern: re.Pattern[str]
    service: str


ROUTES: tuple[Route, ...] = (
    Route(re.compile(r"^/api/auth(?:/.*)?$"), IDENTITY),
    Route(re.compile(r"^/api/jobs/[^/]+/applications/?$"), APPLICATIONS),
    Route(re.compile(r"^/api/me/applications/?$"), APPLICATIONS),
    Route(re.compile(r"^/api/applications(?:/.*)?$"), APPLICATIONS),
    Route(re.compile(r"^/api/employer/jobs(?:/.*)?$"), JOBS),
    Route(re.compile(r"^/api/jobs(?:/.*)?$"), JOBS),
)


def resolve_service(path: str) -> str | None:
    """Return the service responsible for ``path``, or ``None`` if no route matches."""
    for route in ROUTES:
        if route.pattern.match(path):
            return route.service
    return None
