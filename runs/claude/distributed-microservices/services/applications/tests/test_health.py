from pathlib import Path

from app.config import Settings
from app.main import create_app
from app.services.health import HealthService
from tests.conftest import PUBLIC_KEY, running_client


async def test_health_is_ok_when_database_is_available(settings: Settings) -> None:
    async with running_client(create_app(settings)) as client:
        response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "applications", "database": "ok"}


async def test_health_returns_503_when_database_is_unavailable(tmp_path: Path) -> None:
    unreachable = f"sqlite+aiosqlite:///{tmp_path / 'missing-dir' / 'db.sqlite'}"
    settings = Settings(database_url=unreachable, events_enabled=False, jwt_public_key=PUBLIC_KEY)

    async with running_client(create_app(settings)) as client:
        response = await client.get("/health")

    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "service": "applications",
        "database": "unavailable",
    }


class _StaticProbe:
    def __init__(self, available: bool) -> None:
        self.available = available

    async def is_available(self) -> bool:
        return self.available


async def test_health_service_reflects_database_probe() -> None:
    healthy = await HealthService("applications", _StaticProbe(available=True)).check()
    unhealthy = await HealthService("applications", _StaticProbe(available=False)).check()

    assert healthy.healthy
    assert not unhealthy.healthy
    assert unhealthy.service == "applications"
