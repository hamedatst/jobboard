"""Aggregates the internal health endpoints of all business services."""

import asyncio
import logging
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

import httpx

logger = logging.getLogger(__name__)

ComponentStatus = Literal["ok", "unavailable"]
DatabaseStatus = Literal["ok", "unavailable", "unknown"]


@dataclass(frozen=True)
class ServiceHealth:
    name: str
    status: ComponentStatus
    database: DatabaseStatus


@dataclass(frozen=True)
class PlatformHealth:
    services: tuple[ServiceHealth, ...]

    @property
    def healthy(self) -> bool:
        return all(service.status == "ok" for service in self.services)


class HealthAggregator:
    """Polls ``GET /health`` of every service concurrently.

    The platform is healthy only if every service answers 200 and reports its database as
    available. Only sanitised status values are propagated to the public response.
    """

    def __init__(
        self, client: httpx.AsyncClient, service_urls: Mapping[str, str], timeout: float
    ) -> None:
        self._client = client
        self._service_urls = service_urls
        self._timeout = timeout

    async def check(self) -> PlatformHealth:
        results = await asyncio.gather(
            *(self._check_service(name, url) for name, url in self._service_urls.items())
        )
        return PlatformHealth(services=tuple(results))

    async def _check_service(self, name: str, base_url: str) -> ServiceHealth:
        try:
            response = await self._client.get(f"{base_url}/health", timeout=self._timeout)
        except httpx.HTTPError as exc:
            logger.warning("Health check of %s failed: %s", name, type(exc).__name__)
            return ServiceHealth(name=name, status="unavailable", database="unknown")

        database = _database_status(response)
        healthy = response.status_code == httpx.codes.OK and database == "ok"
        return ServiceHealth(
            name=name, status="ok" if healthy else "unavailable", database=database
        )


def _database_status(response: httpx.Response) -> DatabaseStatus:
    try:
        body = response.json()
    except ValueError:
        return "unknown"
    value = body.get("database") if isinstance(body, dict) else None
    if value == "ok":
        return "ok"
    if value == "unavailable":
        return "unavailable"
    return "unknown"
