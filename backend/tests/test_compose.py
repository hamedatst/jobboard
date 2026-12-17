"""Check the rendered local topology using only the Compose CLI."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
OWNERS = ("identity", "jobs", "applications")


@pytest.fixture(scope="module")
def topology():
    if not shutil.which("docker"):
        pytest.skip("Static topology checks require the Docker Compose CLI")
    result = subprocess.run(
        [
            "docker",
            "compose",
            "--env-file",
            ".env.example",
            "config",
            "--format",
            "json",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(result.stdout)


def test_required_services_and_public_entry_points(topology):
    services = topology["services"]
    required = {
        "frontend",
        "gateway",
        "broker",
        *OWNERS,
        *(f"{name}-db" for name in OWNERS),
    }
    assert required <= services.keys()
    assert {name for name, service in services.items() if service.get("ports")} == {
        "frontend",
        "gateway",
    }
    assert all(services[name].get("healthcheck") for name in required)


@pytest.mark.parametrize("owner", OWNERS)
def test_database_has_one_owner_and_persistent_storage(topology, owner):
    services = topology["services"]
    db_name = f"{owner}-db"
    db = services[db_name]
    for network in db["networks"]:
        assert topology["networks"][network]["internal"]
        assert {
            name for name, service in services.items() if network in service["networks"]
        } == {owner, db_name}

    env = services[owner]["environment"]
    assert (env["PGHOST"], env["PGDATABASE"], env["PGUSER"]) == (
        db_name,
        db["environment"]["POSTGRES_DB"],
        db["environment"]["POSTGRES_USER"],
    )
    assert env["PGPASSWORD"] == db["environment"]["POSTGRES_PASSWORD"]
    assert len({services[name]["environment"]["PGUSER"] for name in OWNERS}) == len(
        OWNERS
    )
    (mount,) = db["volumes"]
    assert mount["target"] == "/var/lib/postgresql/data"
    assert mount["type"] == "volume"
    assert mount["source"] in topology["volumes"]
    for name in services:
        if name != db_name:
            assert all(
                other["source"] != mount["source"]
                for other in services[name].get("volumes", [])
            )


def test_access_token_secret_only_reaches_business_services(topology):
    services = topology["services"]
    configured = {
        name
        for name, service in services.items()
        if "ACCESS_TOKEN_SECRET" in service.get("environment", {})
    }
    assert configured == set(OWNERS)
    keys = {services[name]["environment"]["ACCESS_TOKEN_SECRET"] for name in configured}
    assert len(keys) == 1
    assert len(keys.pop().encode()) >= 32


def test_event_workers_can_reach_broker(topology):
    services = topology["services"]
    broker = services["broker"]
    for owner in OWNERS:
        service = services[owner]
        assert service["environment"]["AMQP_HOST"] == "broker"
        assert set(broker["networks"]).intersection(service["networks"])


def test_frontend_reaches_only_gateway_and_gateway_has_no_service_secrets(topology):
    services = topology["services"]
    frontend = services["frontend"]
    gateway = services["gateway"]
    peers = {
        name
        for name, service in services.items()
        if set(frontend["networks"]).intersection(service["networks"])
    }
    assert peers == {"frontend", "gateway"}
    for service in (frontend, gateway):
        variables = service.get("environment", {})
        assert not any(
            key.startswith(("PG", "AMQP_", "ACCESS_TOKEN_")) for key in variables
        )
    for owner in OWNERS:
        assert set(gateway["networks"]).intersection(services[owner]["networks"])
        assert services[owner]["build"]["args"]["COMPONENT"] == owner


def test_broker_keeps_its_data_on_recreation(topology):
    broker = topology["services"]["broker"]
    assert broker.get("hostname")  # RabbitMQ's node name identifies its persisted data.
    (mount,) = broker["volumes"]
    assert mount["target"] == "/var/lib/rabbitmq" and mount["type"] == "volume"
    assert mount["source"] in topology["volumes"]
