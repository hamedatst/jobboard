import asyncio
from dataclasses import dataclass

import httpx

from app.core.config import GatewaySettings


@dataclass(frozen=True)
class ServiceHealthResult:
    name: str
    healthy: bool
    status: str
    database: str


@dataclass(frozen=True)
class AggregatedHealthResult:
    healthy: bool
    status: str
    services: dict[str, dict[str, str]]


class HealthAggregator:
    """Aggregates readiness across all business services and their databases."""

    def __init__(self, settings: GatewaySettings) -> None:
        self._settings = settings

    async def _check_service(
        self,
        client: httpx.AsyncClient,
        name: str,
        base_url: str,
    ) -> ServiceHealthResult:
        url = f"{base_url.rstrip('/')}/health"
        try:
            response = await client.get(url, timeout=self._settings.health_timeout_seconds)
            if response.status_code == 200:
                payload = response.json()
                db_status = str(payload.get("database", "ok"))
                if db_status == "ok":
                    return ServiceHealthResult(
                        name=name,
                        healthy=True,
                        status="ok",
                        database="ok",
                    )
                return ServiceHealthResult(
                    name=name,
                    healthy=False,
                    status="degraded",
                    database="unavailable",
                )
            return ServiceHealthResult(
                name=name,
                healthy=False,
                status="degraded",
                database="unavailable",
            )
        except (httpx.HTTPError, ValueError):
            return ServiceHealthResult(
                name=name,
                healthy=False,
                status="unavailable",
                database="unavailable",
            )

    async def check_all(self, client: httpx.AsyncClient) -> AggregatedHealthResult:
        targets = (
            ("identity", self._settings.identity_service_url),
            ("jobs", self._settings.jobs_service_url),
            ("applications", self._settings.applications_service_url),
        )
        results = await asyncio.gather(
            *(self._check_service(client, name, url) for name, url in targets)
        )
        all_healthy = all(result.healthy for result in results)
        return AggregatedHealthResult(
            healthy=all_healthy,
            status="ok" if all_healthy else "degraded",
            services={
                result.name: {
                    "status": result.status,
                    "database": result.database,
                }
                for result in results
            },
        )
