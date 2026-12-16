"""Check the documented Compose settings without contacting a Docker engine."""

import json
import os
import secrets
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMMAND = [
    "docker",
    "compose",
    "-f",
    "compose.yaml",
    "--env-file",
    ".env.example",
    "config",
]
DEFAULTS = {
    "POSTGRES_USER": "jobboard",
    "POSTGRES_DB": "jobboard",
    "BACKEND_PORT": "8000",
    "FRONTEND_PORT": "5173",
}


def config(**overrides):
    # Ignore ambient project settings, never read or display the local password.
    env = {
        key: value
        for key, value in os.environ.items()
        if key not in DEFAULTS
        and key != "POSTGRES_PASSWORD"
        and not key.startswith("COMPOSE_")
    }
    return subprocess.run(
        [*COMMAND, "--format", "json"],
        check=False,
        cwd=ROOT,
        env=env | overrides,
        capture_output=True,
        text=True,
    )


def check(**overrides):
    result = config(**overrides)
    result.check_returncode()
    expected = DEFAULTS | overrides
    project = json.loads(result.stdout)
    services = project["services"]
    assert set(services) == {"db", "backend", "frontend"}
    db, backend, frontend = (services[name] for name in ("db", "backend", "frontend"))
    assert db["image"].startswith("postgres:18") and not db.get("ports")
    assert all(service["healthcheck"]["test"] for service in services.values())
    assert backend["depends_on"]["db"]["condition"] == "service_healthy"
    assert "backend" in frontend["depends_on"]
    assert "postgres_data" in project["volumes"]
    mounts = {mount["target"]: mount for mount in db["volumes"]}
    data = mounts["/var/lib/postgresql"]
    assert data["type"] == "volume" and data["source"] == "postgres_data"
    init = mounts["/docker-entrypoint-initdb.d/001_initial.sql"]
    baseline = ROOT / "database/001_initial.sql"
    assert init["read_only"] and Path(init["source"]) == baseline and baseline.is_file()
    for name, internal in [("backend", 8000), ("frontend", 80)]:
        service = services[name]
        build = service["build"]
        assert Path(build["context"]) == ROOT / name
        assert (ROOT / name / build.get("dockerfile", "Dockerfile")).is_file()
        (port,) = service["ports"]
        assert port["host_ip"] == "127.0.0.1" and int(port["target"]) == internal
        assert str(port["published"]) == expected[name.upper() + "_PORT"]

    database = db["environment"]
    client = backend["environment"]
    assert client["PGHOST"] == "db" and str(client["PGPORT"]) == "5432"
    assert database["POSTGRES_DB"] == client["PGDATABASE"] == expected["POSTGRES_DB"]
    assert database["POSTGRES_USER"] == client["PGUSER"] == expected["POSTGRES_USER"]
    password = database["POSTGRES_PASSWORD"]
    assert password and password == client["PGPASSWORD"]
    if "POSTGRES_PASSWORD" in overrides:
        assert password == overrides["POSTGRES_PASSWORD"]
    assert password not in json.dumps(frontend)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Enable Python assertions to check the configuration.")
    check()
    check(
        POSTGRES_DB="evaluation",
        POSTGRES_USER="evaluator",
        POSTGRES_PASSWORD=secrets.token_hex(24),
        BACKEND_PORT="18000",
        FRONTEND_PORT="15173",
    )
    missing = config(POSTGRES_PASSWORD="")
    assert missing.returncode != 0 and "POSTGRES_PASSWORD" in missing.stderr
    print(
        "Compose defaults, overrides, password requirement, mounts, ports and service wiring passed"
    )
