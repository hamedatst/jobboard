"""Architectural compliance checks for the layered monolith and Docker Compose topology."""

import ast
import re
from pathlib import Path

import yaml

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent


def _collect_imported_modules(file_path: Path) -> set[str]:
    tree = ast.parse(file_path.read_text(encoding="utf-8"), filename=str(file_path))
    modules: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                modules.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules.add(node.module)
    return modules


def test_api_routes_do_not_import_sqlalchemy_or_db_directly() -> None:
    routes_dir = BACKEND_ROOT / "app" / "api" / "routes"
    route_files = [p for p in routes_dir.glob("*.py") if p.name != "__init__.py"]
    assert route_files, "Expected at least one route module under app/api/routes."

    forbidden_prefixes = ("sqlalchemy", "app.db", "app.repositories")
    for route_file in route_files:
        for imported in _collect_imported_modules(route_file):
            assert not imported.startswith(forbidden_prefixes), (
                f"Route module {route_file.name} must not import {imported} directly."
            )


def test_services_do_not_depend_on_http_framework() -> None:
    services_dir = BACKEND_ROOT / "app" / "services"
    service_files = [p for p in services_dir.glob("*.py") if p.name != "__init__.py"]
    assert service_files, "Expected service modules under app/services."

    forbidden_prefixes = ("fastapi", "starlette", "app.api")
    for service_file in service_files:
        for imported in _collect_imported_modules(service_file):
            assert not imported.startswith(forbidden_prefixes), (
                f"Service module {service_file.name} must not depend on HTTP layer ({imported})."
            )


def test_repositories_do_not_depend_on_services_or_api_layer() -> None:
    repos_dir = BACKEND_ROOT / "app" / "repositories"
    repo_files = [p for p in repos_dir.glob("*.py") if p.name != "__init__.py"]
    assert repo_files, "Expected repository modules under app/repositories."

    forbidden_prefixes = ("fastapi", "starlette", "app.api", "app.services")
    for repo_file in repo_files:
        for imported in _collect_imported_modules(repo_file):
            assert not imported.startswith(forbidden_prefixes), (
                f"Repository module {repo_file.name} must not import upper layer ({imported})."
            )


def test_docker_compose_conforms_to_monolith_topology_and_env_template() -> None:
    compose_path = REPO_ROOT / "docker-compose.yml"
    compose_text = compose_path.read_text(encoding="utf-8")
    compose_data = yaml.safe_load(compose_text)

    # Strictly three components: frontend, single monolith backend, shared PostgreSQL db
    assert set(compose_data["services"].keys()) == {"db", "backend", "frontend"}
    assert "pgdata" in compose_data.get("volumes", {})
    assert any("pgdata:" in vol for vol in compose_data["services"]["db"]["volumes"])

    # No message brokers or distributed event infrastructure
    lower_compose = compose_text.lower()
    for forbidden in ("rabbitmq", "kafka", "redis", "nats", "celery"):
        assert forbidden not in lower_compose

    # Every ${VAR...} referenced in docker-compose.yml is documented in .env.example
    referenced_vars = set(re.findall(r"\$\{([A-Z0-9_]+)(?::-[^}]*)?\}", compose_text))
    env_example_text = (REPO_ROOT / ".env.example").read_text(encoding="utf-8")
    documented_vars = {
        line.split("=", 1)[0].strip()
        for line in env_example_text.splitlines()
        if line.strip() and not line.strip().startswith("#") and "=" in line
    }
    assert referenced_vars <= documented_vars, (
        f"Undocumented env vars in docker-compose.yml: {referenced_vars - documented_vars}"
    )
