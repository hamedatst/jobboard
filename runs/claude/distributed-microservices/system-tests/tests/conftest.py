"""Shared fixtures for the system-level checks: the repository, its Compose file and its code."""

import ast
import re
import subprocess
import sys
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
BUSINESS_SERVICES = ("identity", "jobs", "applications")
DATABASES = {service: f"{service}-db" for service in BUSINESS_SERVICES}
DATA_NETWORKS = {service: f"{service}-data" for service in BUSINESS_SERVICES}
REQUIRED_COMPOSE_SERVICES = {
    "frontend",
    "gateway",
    *BUSINESS_SERVICES,
    *DATABASES.values(),
    "broker",
}
VARIABLE = re.compile(r"\$\{(?P<name>[A-Z0-9_]+)(?P<modifier>:?[-?])?[^}]*\}")


def service_dir(service: str) -> Path:
    return ROOT / "services" / service


@pytest.fixture(scope="session")
def compose() -> dict[str, Any]:
    document: dict[str, Any] = yaml.safe_load((ROOT / "docker-compose.yml").read_text())
    return document


@pytest.fixture(scope="session")
def compose_services(compose: dict[str, Any]) -> dict[str, dict[str, Any]]:
    services: dict[str, dict[str, Any]] = compose["services"]
    return services


def variables_in(value: object) -> set[str]:
    """Names of the ``${VAR}`` references in a Compose value (strings, lists or mappings)."""
    if isinstance(value, str):
        return {match["name"] for match in VARIABLE.finditer(value)}
    if isinstance(value, dict):
        return set().union(*(variables_in(item) for item in value.values()))
    if isinstance(value, list):
        return set().union(*(variables_in(item) for item in value))
    return set()


@dataclass(frozen=True)
class Module:
    """A Python source file of a component, parsed once."""

    path: Path
    tree: ast.Module

    @property
    def imports(self) -> set[str]:
        """Every imported module name (``import a.b`` and ``from a.b import c`` give ``a.b``)."""
        names: set[str] = set()
        for node in ast.walk(self.tree):
            if isinstance(node, ast.Import):
                names.update(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                names.add(node.module)
        return names

    def imports_any(self, *packages: str) -> set[str]:
        return {
            name
            for name in self.imports
            if any(name == package or name.startswith(f"{package}.") for package in packages)
        }

    @property
    def string_constants(self) -> Iterator[str]:
        for node in ast.walk(self.tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                yield node.value

    @property
    def called_attributes(self) -> set[str]:
        return {
            node.func.attr
            for node in ast.walk(self.tree)
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
        }


def modules(directory: Path) -> list[Module]:
    return [
        Module(path, ast.parse(path.read_text(), filename=str(path)))
        for path in sorted(directory.rglob("*.py"))
        if "__pycache__" not in path.parts
    ]


def run_python(component: Path, code: str, stdin: str = "") -> str:
    """Run ``code`` with a component's own ``app`` package importable; return its output."""
    completed = subprocess.run(
        [sys.executable, "-c", code],
        cwd=component,
        input=stdin,
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    assert completed.returncode == 0, completed.stderr
    return completed.stdout
