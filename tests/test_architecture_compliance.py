import ast
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVICES_DIR = ROOT / "services"
FRONTEND_SRC = ROOT / "frontend" / "src"

BUSINESS_SERVICES = ("identity", "jobs", "applications")
ALL_PYTHON_SERVICES = ("gateway", "identity", "jobs", "applications")


def _imported_modules(py_file: Path) -> set[str]:
    tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
    modules: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                modules.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules.add(node.module)
    return modules


def test_business_services_do_not_call_each_other_synchronously() -> None:
    forbidden_http_clients = {"httpx", "requests", "aiohttp", "urllib.request", "http.client"}
    forbidden_hosts = ("identity:8001", "jobs:8002", "applications:8003")

    for service_name in BUSINESS_SERVICES:
        app_dir = SERVICES_DIR / service_name / "app"
        for py_file in app_dir.rglob("*.py"):
            imports = _imported_modules(py_file)
            for client_mod in forbidden_http_clients:
                assert not any(
                    imp == client_mod or imp.startswith(f"{client_mod}.") for imp in imports
                ), f"{py_file} imports HTTP client {client_mod}"
            source = py_file.read_text(encoding="utf-8")
            for host in forbidden_hosts:
                assert host not in source, f"{py_file} references internal service host {host}"


def test_gateway_contains_no_database_broker_or_jwt_dependencies() -> None:
    gateway_app = SERVICES_DIR / "gateway" / "app"
    forbidden = {"sqlalchemy", "psycopg", "alembic", "pika", "jwt", "argon2"}
    for py_file in gateway_app.rglob("*.py"):
        imports = _imported_modules(py_file)
        for mod in forbidden:
            assert not any(
                imp == mod or imp.startswith(f"{mod}.") for imp in imports
            ), f"Gateway file {py_file} must not import {mod}"


def test_business_services_maintain_layered_structure_and_api_isolation() -> None:
    required_layers = ("api", "services", "repositories", "db", "events", "core")
    for service_name in BUSINESS_SERVICES:
        app_dir = SERVICES_DIR / service_name / "app"
        for layer in required_layers:
            assert (app_dir / layer).is_dir(), f"{service_name} missing layer {layer}"

        # Route handlers must not execute SQLAlchemy queries directly
        api_dir = app_dir / "api"
        for py_file in api_dir.rglob("*.py"):
            imports = _imported_modules(py_file)
            assert not any(
                imp == "sqlalchemy" or imp.startswith("sqlalchemy.") for imp in imports
            ), f"API layer file {py_file} must not import sqlalchemy directly"


def test_requirements_txt_matches_pyproject_dependencies_for_all_services() -> None:
    for service_name in ALL_PYTHON_SERVICES:
        service_dir = SERVICES_DIR / service_name
        pyproject = tomllib.loads((service_dir / "pyproject.toml").read_text(encoding="utf-8"))
        pyproject_deps = set(pyproject["project"]["dependencies"])
        req_deps = {
            line.strip()
            for line in (service_dir / "requirements.txt").read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.strip().startswith("#")
        }
        assert pyproject_deps == req_deps, (
            f"{service_name}: requirements.txt and pyproject.toml dependencies diverged"
        )


def test_frontend_communicates_only_via_api_prefix_without_internal_service_urls() -> None:
    forbidden = (
        "identity:8001",
        "jobs:8002",
        "applications:8003",
        "identity-db",
        "jobs-db",
        "applications-db",
        "amqp://",
    )
    for src_file in FRONTEND_SRC.rglob("*"):
        if src_file.is_file() and src_file.suffix in {".ts", ".tsx"}:
            content = src_file.read_text(encoding="utf-8")
            for token in forbidden:
                assert token not in content, f"Frontend file {src_file} references {token}"
