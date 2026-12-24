"""Static checks of docker-compose.yml against architecture §3 to §8 and NFR-02 to NFR-04.

They verify what can be verified without starting containers: service names, data ownership at
the network and credential level, persistent storage, published ports and configuration.
"""

import re
from typing import Any

import pytest

from tests.conftest import (
    BUSINESS_SERVICES,
    DATA_NETWORKS,
    DATABASES,
    REQUIRED_COMPOSE_SERVICES,
    ROOT,
    VARIABLE,
    variables_in,
)

ServiceMap = dict[str, dict[str, Any]]


def environment(service: dict[str, Any]) -> dict[str, str]:
    env: dict[str, str] = service.get("environment", {})
    return env


def networks(service: dict[str, Any]) -> set[str]:
    return set(service.get("networks", []))


def test_the_required_compose_services_exist_and_no_others(compose_services: ServiceMap) -> None:
    # Additional services would have to be documented (architecture §3); there are none.
    assert set(compose_services) == REQUIRED_COMPOSE_SERVICES


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_each_business_service_is_built_from_its_own_directory(
    compose_services: ServiceMap, service: str
) -> None:
    assert compose_services[service]["build"] == f"./services/{service}"


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_each_business_service_connects_only_to_its_own_database(
    compose_services: ServiceMap, service: str
) -> None:
    definition = compose_services[service]
    other_databases = set(DATABASES.values()) - {DATABASES[service]}
    other_networks = set(DATA_NETWORKS.values()) - {DATA_NETWORKS[service]}

    assert environment(definition)["DB_HOST"] == DATABASES[service]
    assert DATABASES[service] in definition["depends_on"]
    assert not other_databases & set(definition["depends_on"])
    assert DATA_NETWORKS[service] in networks(definition)
    assert not other_networks & networks(definition)


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_only_the_owning_service_can_reach_a_database(
    compose_services: ServiceMap, service: str
) -> None:
    members = {
        name
        for name, definition in compose_services.items()
        if DATA_NETWORKS[service] in networks(definition)
    }

    assert members == {service, DATABASES[service]}
    assert networks(compose_services[DATABASES[service]]) == {DATA_NETWORKS[service]}


def test_database_credentials_are_not_shared(compose_services: ServiceMap) -> None:
    credentials = {
        service: variables_in(
            {
                key: value
                for key, value in environment(compose_services[service]).items()
                if key in {"DB_NAME", "DB_USER", "DB_PASSWORD"}
            }
        )
        for service in BUSINESS_SERVICES
    }

    for service, names in credentials.items():
        assert len(names) == 3, service
        for other, other_names in credentials.items():
            if other != service:
                assert not names & other_names, (service, other)


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_each_database_is_initialised_with_its_services_credentials(
    compose_services: ServiceMap, service: str
) -> None:
    service_env = environment(compose_services[service])
    database_env = environment(compose_services[DATABASES[service]])

    # The same expressions, defaults included, so both sides always resolve to the same values.
    assert database_env["POSTGRES_DB"] == service_env["DB_NAME"]
    assert database_env["POSTGRES_USER"] == service_env["DB_USER"]
    assert database_env["POSTGRES_PASSWORD"] == service_env["DB_PASSWORD"]
    assert variables_in(service_env["DB_PASSWORD"]) == {f"{service.upper()}_DB_PASSWORD"}


@pytest.mark.parametrize("stateful", [*DATABASES.values(), "broker"])
def test_databases_and_the_broker_use_named_volumes(
    compose: dict[str, Any], compose_services: ServiceMap, stateful: str
) -> None:
    volumes = compose_services[stateful]["volumes"]
    named = [volume.split(":")[0] for volume in volumes]
    data_dir = "/var/lib/rabbitmq" if stateful == "broker" else "/var/lib/postgresql/data"

    assert len(volumes) == 1
    assert volumes[0].endswith(f":{data_dir}")
    assert named[0] in compose["volumes"]  # a named volume, not a bind mount


def test_only_the_frontend_and_the_gateway_publish_ports(compose_services: ServiceMap) -> None:
    published = {name for name, definition in compose_services.items() if "ports" in definition}

    assert published == {"frontend", "gateway"}


def test_the_frontend_reaches_only_the_gateway(compose_services: ServiceMap) -> None:
    frontend = compose_services["frontend"]

    assert networks(frontend) == {"edge"}
    assert environment(frontend)["GATEWAY_URL"] == "http://gateway:8000"
    edge_members = {
        name for name, definition in compose_services.items() if "edge" in networks(definition)
    }
    assert edge_members == {"frontend", "gateway"}


def test_the_gateway_routes_to_the_services_and_has_no_data_access(
    compose_services: ServiceMap,
) -> None:
    gateway = compose_services["gateway"]
    env = environment(gateway)

    assert networks(gateway) == {"edge", "services"}
    assert {key: env[key] for key in env if key.endswith("_SERVICE_URL")} == {
        "IDENTITY_SERVICE_URL": "http://identity:8000",
        "JOBS_SERVICE_URL": "http://jobs:8000",
        "APPLICATIONS_SERVICE_URL": "http://applications:8000",
    }
    assert not [key for key in env if key.startswith(("DB_", "RABBITMQ_", "JWT_"))]


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_business_services_use_the_broker_and_are_not_publicly_reachable(
    compose_services: ServiceMap, service: str
) -> None:
    definition = compose_services[service]

    assert networks(definition) == {"services", "messaging", DATA_NETWORKS[service]}
    assert environment(definition)["RABBITMQ_HOST"] == "broker"
    assert environment(definition)["EVENTS_EXCHANGE"] == "jobboard.events"


def test_internal_networks_have_no_outside_access(compose: dict[str, Any]) -> None:
    internal = {
        name for name, options in compose["networks"].items() if (options or {}).get("internal")
    }

    assert internal == {"services", "messaging", *DATA_NETWORKS.values()}


def test_only_the_identity_service_holds_the_token_signing_key(
    compose_services: ServiceMap,
) -> None:
    holders = {
        name
        for name, definition in compose_services.items()
        if "JWT_PRIVATE_KEY" in environment(definition)
    }
    verifiers = {
        name
        for name, definition in compose_services.items()
        if "JWT_PUBLIC_KEY" in environment(definition)
    }

    assert holders == {"identity"}
    assert verifiers == {"jobs", "applications"}


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_services_start_after_their_database_and_the_broker_are_healthy(
    compose_services: ServiceMap, service: str
) -> None:
    depends_on = compose_services[service]["depends_on"]

    assert depends_on == {
        DATABASES[service]: {"condition": "service_healthy"},
        "broker": {"condition": "service_healthy"},
    }


def test_every_container_has_a_health_check(compose_services: ServiceMap) -> None:
    assert [
        name for name, definition in compose_services.items() if "healthcheck" not in definition
    ] == []


def test_secrets_have_no_defaults(compose_services: ServiceMap) -> None:
    secrets = {"DB_PASSWORD", "POSTGRES_PASSWORD", "RABBITMQ_PASSWORD", "RABBITMQ_DEFAULT_PASS"}
    secrets |= {"JWT_PRIVATE_KEY", "JWT_PUBLIC_KEY"}

    for name, definition in compose_services.items():
        for key, value in environment(definition).items():
            if key in secrets:
                match = VARIABLE.fullmatch(value)
                assert match is not None, (name, key)
                assert match["modifier"] == ":?", (name, key)  # Compose refuses to start without it


def env_example() -> dict[str, str]:
    values: dict[str, str] = {}
    for line in (ROOT / ".env.example").read_text().splitlines():
        if line and not line.startswith("#"):
            name, _, value = line.partition("=")
            values[name] = value
    return values


def test_env_example_defines_every_required_variable() -> None:
    text = (ROOT / "docker-compose.yml").read_text()
    referenced = {match["name"] for match in VARIABLE.finditer(text)}
    required = {match["name"] for match in VARIABLE.finditer(text) if match["modifier"] == ":?"}
    defined = env_example()

    assert required <= set(defined)
    assert set(defined) <= referenced  # no stale entries in the template
    assert all(defined[name] for name in required)


def test_env_example_uses_distinct_placeholder_passwords() -> None:
    passwords = [value for name, value in env_example().items() if name.endswith("_PASSWORD")]

    assert len(passwords) == len(set(passwords)) == 4
    assert all(re.fullmatch(r"change-me-[a-z-]+", value) for value in passwords)
