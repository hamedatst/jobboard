"""Architectural compliance checks for the layered monolith."""

import ast
from pathlib import Path


def test_api_routes_do_not_import_sqlalchemy_or_db_directly() -> None:
    routes_dir = Path(__file__).resolve().parents[1] / "app" / "api" / "routes"
    route_files = [p for p in routes_dir.glob("*.py") if p.name != "__init__.py"]
    assert route_files, "Expected at least one route module under app/api/routes."

    forbidden_prefixes = ("sqlalchemy", "app.db", "app.repositories")
    for route_file in route_files:
        tree = ast.parse(route_file.read_text(encoding="utf-8"), filename=str(route_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith(forbidden_prefixes), (
                        f"Route module {route_file.name} must not import {alias.name} directly."
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith(forbidden_prefixes), (
                    f"Route module {route_file.name} must not import from {node.module} directly."
                )
