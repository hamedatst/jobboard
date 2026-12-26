"""Automated architectural compliance tests for the modular monolith boundaries."""

import ast
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
BUSINESS_MODULES = ("identity", "jobs", "applications")
REQUIRED_LAYERS = ("api", "service", "data")


def _iter_python_files(directory: Path) -> list[Path]:
    return sorted(directory.rglob("*.py"))


def _extract_imported_modules(file_path: Path) -> set[str]:
    tree = ast.parse(file_path.read_text(encoding="utf-8"), filename=str(file_path))
    imports: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            imports.add(node.module)
    return imports


def test_business_modules_and_internal_layers_exist() -> None:
    for module_name in BUSINESS_MODULES:
        module_dir = BACKEND_ROOT / module_name
        assert module_dir.is_dir(), f"Missing top-level module package: {module_name}"
        assert (module_dir / "public.py").is_file(), f"Missing public interface in {module_name}"
        for layer in REQUIRED_LAYERS:
            assert (module_dir / layer).is_dir(), f"Missing {layer} layer in {module_name}"


def test_cross_module_imports_use_only_public_interfaces() -> None:
    violations: list[str] = []

    for module_name in BUSINESS_MODULES:
        module_dir = BACKEND_ROOT / module_name
        other_modules = {m for m in BUSINESS_MODULES if m != module_name}

        for py_file in _iter_python_files(module_dir):
            for imported in _extract_imported_modules(py_file):
                root_pkg = imported.split(".")[0]
                if root_pkg in other_modules and imported != f"{root_pkg}.public":
                    rel = py_file.relative_to(BACKEND_ROOT)
                    violations.append(f"{rel} illegally imports {imported}")

    assert not violations, "Module boundary violations:\n" + "\n".join(violations)


def test_public_interfaces_do_not_expose_persistence_models_or_sqlalchemy() -> None:
    violations: list[str] = []

    for module_name in BUSINESS_MODULES:
        public_file = BACKEND_ROOT / module_name / "public.py"
        for imported in _extract_imported_modules(public_file):
            segments = imported.split(".")
            if imported.startswith("sqlalchemy") or "data" in segments:
                violations.append(f"{module_name}/public.py illegally imports {imported}")

    assert not violations, "Public interface leakage:\n" + "\n".join(violations)


def test_shared_package_does_not_depend_on_business_modules() -> None:
    forbidden_roots = set(BUSINESS_MODULES) | {"composition"}
    violations: list[str] = []

    for py_file in _iter_python_files(BACKEND_ROOT / "shared"):
        for imported in _extract_imported_modules(py_file):
            root_pkg = imported.split(".")[0]
            if root_pkg in forbidden_roots:
                rel = py_file.relative_to(BACKEND_ROOT)
                violations.append(f"{rel} illegally imports {imported}")

    assert not violations, "Shared package coupling violations:\n" + "\n".join(violations)


def test_business_module_dependencies_are_acyclic() -> None:
    graph: dict[str, set[str]] = {module: set() for module in BUSINESS_MODULES}

    for module_name in BUSINESS_MODULES:
        for py_file in _iter_python_files(BACKEND_ROOT / module_name):
            for imported in _extract_imported_modules(py_file):
                root_pkg = imported.split(".")[0]
                if root_pkg in BUSINESS_MODULES and root_pkg != module_name:
                    graph[module_name].add(root_pkg)

    visiting: set[str] = set()
    visited: set[str] = set()

    def has_cycle(node: str) -> bool:
        if node in visiting:
            return True
        if node in visited:
            return False
        visiting.add(node)
        for dep in graph[node]:
            if has_cycle(dep):
                return True
        visiting.remove(node)
        visited.add(node)
        return False

    for module_name in BUSINESS_MODULES:
        assert not has_cycle(module_name), f"Cycle detected in module dependencies: {graph}"


def test_each_table_is_owned_by_its_designated_module() -> None:
    from applications.data.models import Application
    from identity.data.models import User
    from jobs.data.models import Job

    assert User.__tablename__ == "users"
    assert Job.__tablename__ == "jobs"
    assert Application.__tablename__ == "applications"


def test_api_layers_do_not_bypass_service_layer_to_access_data_or_sqlalchemy() -> None:
    violations: list[str] = []

    for module_name in BUSINESS_MODULES:
        api_dir = BACKEND_ROOT / module_name / "api"
        for py_file in _iter_python_files(api_dir):
            for imported in _extract_imported_modules(py_file):
                segments = imported.split(".")
                if imported.startswith("sqlalchemy") or "data" in segments:
                    rel = py_file.relative_to(BACKEND_ROOT)
                    violations.append(f"{rel} illegally imports {imported}")

    assert not violations, "API-to-data layer violations:\n" + "\n".join(violations)


def test_data_layers_never_import_other_business_modules() -> None:
    violations: list[str] = []

    for module_name in BUSINESS_MODULES:
        data_dir = BACKEND_ROOT / module_name / "data"
        other_modules = {m for m in BUSINESS_MODULES if m != module_name}
        for py_file in _iter_python_files(data_dir):
            for imported in _extract_imported_modules(py_file):
                root_pkg = imported.split(".")[0]
                if root_pkg in other_modules:
                    rel = py_file.relative_to(BACKEND_ROOT)
                    violations.append(f"{rel} illegally imports {imported}")

    assert not violations, "Cross-module data-layer coupling:\n" + "\n".join(violations)


def test_composition_wires_only_api_routers_and_contains_no_business_layer_imports() -> None:
    violations: list[str] = []

    for py_file in _iter_python_files(BACKEND_ROOT / "composition"):
        for imported in _extract_imported_modules(py_file):
            root_pkg = imported.split(".")[0]
            if root_pkg in BUSINESS_MODULES and not imported.startswith(f"{root_pkg}.api"):
                rel = py_file.relative_to(BACKEND_ROOT)
                violations.append(f"{rel} illegally imports {imported}")

    assert not violations, "Composition root boundary violations:\n" + "\n".join(violations)
