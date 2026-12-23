"""Static architecture-compliance checks of the source code (architecture §4 to §7, §10).

Each test reads the components' Python or TypeScript sources; nothing is executed.
"""

import re

import pytest

from tests.conftest import BUSINESS_SERVICES, DATABASES, ROOT, Module, modules, service_dir

HTTP_CLIENTS = ("httpx", "requests", "aiohttp", "urllib.request", "http.client", "urllib3")
COMPONENTS = r"(?:identity|jobs|applications|gateway)"
OTHER_SERVICE_ADDRESS = re.compile(rf"https?://{COMPONENTS}\b|\b{COMPONENTS}:\d{{2,5}}\b")
ROUTE_MODULE_EXCLUSIONS = {"__init__.py", "dependencies.py", "errors.py"}
DATABASE_CALLS = {"execute", "scalars", "scalar", "commit", "rollback", "flush", "get_bind"}


def app_modules(service: str) -> list[Module]:
    return modules(service_dir(service) / "app")


def route_modules(service: str) -> list[Module]:
    return [
        module
        for module in modules(service_dir(service) / "app" / "api")
        if module.path.name not in ROUTE_MODULE_EXCLUSIONS
    ]


def requirement_names(path: str) -> set[str]:
    names = set()
    for line in (ROOT / path).read_text().splitlines():
        if line and not line.startswith(("#", "-r")):
            names.add(re.split(r"[\[=<>~ ]", line, maxsplit=1)[0].lower())
    return names


# --- §5 Communication: no synchronous calls between services ----------------------------------


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_business_services_have_no_http_client(service: str) -> None:
    clients = {
        str(module.path): module.imports_any(*HTTP_CLIENTS) for module in app_modules(service)
    }

    assert {path: found for path, found in clients.items() if found} == {}
    assert not requirement_names(f"services/{service}/requirements.txt") & {
        "httpx",
        "requests",
        "aiohttp",
        "urllib3",
    }


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_business_services_do_not_address_other_components(service: str) -> None:
    addresses = [
        (module.path.name, value)
        for module in app_modules(service)
        for value in module.string_constants
        if OTHER_SERVICE_ADDRESS.search(value)
    ]

    assert addresses == []


# --- §4 Data ownership -------------------------------------------------------------------------


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_business_services_never_name_another_services_database(service: str) -> None:
    others = set(DATABASES.values()) - {DATABASES[service]}
    mentions = [
        (module.path.name, value)
        for module in app_modules(service)
        for value in module.string_constants
        if any(other in value for other in others)
    ]

    assert mentions == []


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_each_service_has_its_own_migrations(service: str) -> None:
    directory = service_dir(service)

    assert (directory / "alembic.ini").is_file()
    assert list((directory / "migrations" / "versions").glob("*.py"))


def test_the_applications_service_keeps_read_models_instead_of_foreign_tables() -> None:
    models = (service_dir("applications") / "app" / "db" / "models.py").read_text()
    tables = set(re.findall(r'__tablename__ = "(\w+)"', models))

    assert tables == {"applications", "job_snapshots", "user_snapshots", "processed_events"}


# --- §6 Service internal structure -------------------------------------------------------------


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
@pytest.mark.parametrize("layer", ["api", "services", "repositories", "db", "events", "schemas"])
def test_each_service_has_the_layered_packages(service: str, layer: str) -> None:
    assert (service_dir(service) / "app" / layer / "__init__.py").is_file()


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_route_handlers_do_not_access_the_database(service: str) -> None:
    for module in route_modules(service):
        assert module.imports_any("sqlalchemy", "app.repositories") == set(), module.path
        assert module.called_attributes & DATABASE_CALLS == set(), module.path


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_the_service_layer_does_not_depend_on_http_or_the_broker(service: str) -> None:
    for module in modules(service_dir(service) / "app" / "services"):
        assert module.imports_any("fastapi", "starlette", "app.api", "aio_pika") == set(), (
            module.path
        )


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_repositories_depend_on_no_upper_layer(service: str) -> None:
    for module in modules(service_dir(service) / "app" / "repositories"):
        # The outbox repository stores event envelopes, but delivery stays in the event components.
        forbidden = module.imports_any(
            "fastapi", "aio_pika", "app.api", "app.services", "app.events"
        )
        assert forbidden - {"app.events.envelope"} == set(), module.path


@pytest.mark.parametrize(
    ("service", "components"),
    [
        ("identity", {"publisher.py", "relay.py", "envelope.py", "catalog.py"}),
        ("jobs", {"publisher.py", "relay.py", "envelope.py", "catalog.py"}),
        ("applications", {"consumer.py", "processor.py", "handlers.py", "contracts.py"}),
    ],
)
def test_event_publishing_and_consuming_are_separate_components(
    service: str, components: set[str]
) -> None:
    present = {path.name for path in (service_dir(service) / "app" / "events").glob("*.py")}

    assert components <= present


@pytest.mark.parametrize("service", ["identity", "jobs"])
def test_events_are_written_through_the_outbox(service: str) -> None:
    # Use cases record events in the outbox in their transaction; only the relay publishes.
    publishers = [
        module.path.relative_to(service_dir(service)).as_posix()
        for module in app_modules(service)
        if module.imports_any("aio_pika")
    ]

    assert sorted(publishers) == ["app/events/broker.py", "app/events/publisher.py"]


# --- §7 Authentication and security ------------------------------------------------------------


@pytest.mark.parametrize("service", ["jobs", "applications"])
def test_other_services_verify_tokens_locally_with_the_public_key(service: str) -> None:
    config = (service_dir(service) / "app" / "config.py").read_text()
    verifier = (service_dir(service) / "app" / "security" / "tokens.py").read_text()

    assert "jwt_public_key" in config
    for module in modules(service_dir(service) / "app"):  # these services cannot issue tokens
        source = module.path.read_text()
        for marker in ("private_key", "PrivateKey", "jwt.encode"):
            assert marker not in source, (module.path, marker)
    assert 'ALGORITHM = "EdDSA"' in verifier  # pinned: no "none" or HMAC key confusion
    assert "algorithms=[ALGORITHM]" in verifier


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_role_and_ownership_rules_live_in_the_service_layer(service: str) -> None:
    for module in route_modules(service):
        source = module.path.read_text()
        assert "Role." not in source, module.path
        assert "employer_id ==" not in source, module.path
        assert "candidate_id ==" not in source, module.path


# --- §2/§5 Gateway and frontend --------------------------------------------------------------


def test_the_gateway_contains_no_business_logic_or_data_access() -> None:
    gateway = modules(ROOT / "gateway" / "app")

    for module in gateway:
        assert module.imports_any("sqlalchemy", "asyncpg", "aio_pika", "jwt") == set(), module.path
    assert not requirement_names("gateway/requirements.txt") & {
        "sqlalchemy",
        "asyncpg",
        "aio-pika",
        "pyjwt",
        "alembic",
    }


def test_the_frontend_container_forwards_only_api_requests_to_the_gateway() -> None:
    config = (ROOT / "frontend" / "nginx" / "default.conf.template").read_text()

    assert re.findall(r"proxy_pass\s+([^;]+);", config) == ["$gateway_upstream"]
    assert "set $gateway_upstream ${GATEWAY_URL};" in config
    # Prefix locations are chosen by the longest match, so their order does not matter.
    assert sorted(re.findall(r"location\s+(\S+)\s*\{", config)) == ["/", "/api/", "/assets/"]


def test_the_frontend_calls_only_its_own_origin() -> None:
    sources = [
        path
        for path in (ROOT / "frontend" / "src").rglob("*.ts*")
        if ".test." not in path.name and "test" not in path.parts
    ]
    absolute = [
        (path.name, url)
        for path in sources
        for url in re.findall(r"https?://[A-Za-z0-9][A-Za-z0-9.-]*(?::\d+)?", path.read_text())
        if url not in {"https://example.com", "http://www.w3.org"}
    ]
    client = (ROOT / "frontend" / "src" / "api" / "httpClient.ts").read_text()

    assert absolute == []
    assert "export const API_BASE_PATH = '/api';" in client
