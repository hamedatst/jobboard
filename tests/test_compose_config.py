from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
COMPOSE_PATH = ROOT / "docker-compose.yml"
ENV_EXAMPLE_PATH = ROOT / ".env.example"
NGINX_CONF_PATH = ROOT / "frontend" / "nginx.conf"

REQUIRED_COMPOSE_SERVICES = {
    "frontend",
    "gateway",
    "identity",
    "jobs",
    "applications",
    "identity-db",
    "jobs-db",
    "applications-db",
    "broker",
}


def _load_compose() -> dict:
    return yaml.safe_load(COMPOSE_PATH.read_text(encoding="utf-8"))


def test_required_compose_services_exist() -> None:
    compose = _load_compose()
    services = set(compose["services"].keys())
    assert REQUIRED_COMPOSE_SERVICES.issubset(services)


def test_each_database_and_broker_uses_dedicated_named_volume() -> None:
    compose = _load_compose()
    declared_volumes = set(compose.get("volumes", {}).keys())

    expected_mounts = {
        "identity-db": ("identity_db_data", "/var/lib/postgresql/data"),
        "jobs-db": ("jobs_db_data", "/var/lib/postgresql/data"),
        "applications-db": ("applications_db_data", "/var/lib/postgresql/data"),
        "broker": ("broker_data", "/var/lib/rabbitmq"),
    }

    seen_volumes: set[str] = set()
    for service_name, (volume_name, mount_path) in expected_mounts.items():
        assert volume_name in declared_volumes
        assert volume_name not in seen_volumes
        seen_volumes.add(volume_name)
        service_volumes = compose["services"][service_name].get("volumes", [])
        assert f"{volume_name}:{mount_path}" in service_volumes


def test_strict_database_ownership_and_credential_isolation() -> None:
    compose = _load_compose()
    services = compose["services"]

    db_env_pairs = []
    for db_name in ("identity-db", "jobs-db", "applications-db"):
        env = services[db_name]["environment"]
        db_env_pairs.append((env["POSTGRES_DB"], env["POSTGRES_USER"], env["POSTGRES_PASSWORD"]))

    # Each database has distinct DB name, username, and password variables
    assert len({entry[0] for entry in db_env_pairs}) == 3
    assert len({entry[1] for entry in db_env_pairs}) == 3
    assert len({entry[2] for entry in db_env_pairs}) == 3

    ownership = {
        "identity": ("identity-db", {"jobs-db", "applications-db"}),
        "jobs": ("jobs-db", {"identity-db", "applications-db"}),
        "applications": ("applications-db", {"identity-db", "jobs-db"}),
    }
    for service_name, (owned_db, forbidden_dbs) in ownership.items():
        db_url = services[service_name]["environment"]["DATABASE_URL"]
        assert f"@{owned_db}:5432/" in db_url
        for forbidden in forbidden_dbs:
            assert forbidden not in db_url

    gateway_env = services["gateway"]["environment"]
    assert "DATABASE_URL" not in gateway_env
    assert "BROKER_URL" not in gateway_env


def test_frontend_communicates_only_with_gateway() -> None:
    nginx_conf = NGINX_CONF_PATH.read_text(encoding="utf-8")
    assert "resolver 127.0.0.11" in nginx_conf
    assert "set $gateway_upstream http://gateway:8000;" in nginx_conf
    assert "proxy_pass $gateway_upstream;" in nginx_conf
    for forbidden in (
        "identity:8001",
        "jobs:8002",
        "applications:8003",
        "identity-db",
        "jobs-db",
        "applications-db",
    ):
        assert forbidden not in nginx_conf


def test_build_contexts_and_env_example_exist() -> None:
    compose = _load_compose()
    for service_name, config in compose["services"].items():
        build = config.get("build")
        if isinstance(build, dict):
            context_dir = ROOT / build["context"]
            dockerfile = context_dir / build.get("dockerfile", "Dockerfile")
            assert context_dir.is_dir(), f"Missing build context for {service_name}"
            assert dockerfile.is_file(), f"Missing Dockerfile for {service_name}"

    assert ENV_EXAMPLE_PATH.is_file()
    env_text = ENV_EXAMPLE_PATH.read_text(encoding="utf-8")
    for required_var in (
        "FRONTEND_PORT",
        "GATEWAY_PORT",
        "JWT_SECRET",
        "IDENTITY_DB_PASSWORD",
        "JOBS_DB_PASSWORD",
        "APPLICATIONS_DB_PASSWORD",
        "BROKER_USER",
        "BROKER_PASSWORD",
    ):
        assert f"{required_var}=" in env_text
