"""Static checks of the modular monolith boundaries.

See docs/architecture-modular-monolith.md, sections 3, 4, 5 and 7:

* the modules ``identity``, ``jobs`` and ``applications`` are top-level packages;
* other modules and the composition root (``app``) import a module only through
  its public interface ``<module>.public``, which exposes no persistence models;
* ``shared`` depends on neither the modules nor the composition root;
* modules do not depend on the composition root;
* dependencies between modules contain no cycle;
* every table is owned by exactly one module;
* each implemented module separates API, service and data-access layers, and
  its API layer does not access persistence directly.
"""

import ast
import inspect
from functools import cache
from graphlib import CycleError, TopologicalSorter
from importlib import import_module
from pathlib import Path

import pytest
from sqlalchemy.orm import Session

from shared.database import Base

BACKEND_ROOT = Path(__file__).resolve().parents[1]
MODULES = ("identity", "jobs", "applications")
COMPOSITION_ROOT = "app"
SHARED = "shared"
PUBLIC_INTERFACE = "public"

# Module file conventions (see README, "Backend architecture").
API_LAYER = ("api", "schemas")
SERVICE_LAYER = ("service",)
DATA_ACCESS_LAYER = ("repository", "models")
REQUIRED_LAYER_FILES = ("public", "api", "service", "repository", "models")
SQL_CONSTRUCTS = {"select", "insert", "update", "delete", "text"}

# Table ownership from the architecture specification (section 3).
TABLE_OWNERS = {"users": "identity", "jobs": "jobs", "applications": "applications"}

# Module dependencies documented in the README ("Modules and dependencies").
DOCUMENTED_DEPENDENCIES: dict[str, set[str]] = {
    "identity": set(),
    "jobs": {"identity"},
    "applications": {"identity", "jobs"},
}


def implemented_modules() -> list[str]:
    """Modules that contain more than their package marker."""
    return [
        module
        for module in MODULES
        if any(path.name != "__init__.py" for path in (BACKEND_ROOT / module).glob("*.py"))
    ]


def python_files(package: str) -> list[Path]:
    return sorted((BACKEND_ROOT / package).rglob("*.py"))


def parse_import_targets(source: str, package: tuple[str, ...]) -> frozenset[str]:
    """Fully qualified names imported by Python source located in ``package``.

    ``from a.b import c`` yields ``a.b.c`` because ``c`` may be a submodule;
    relative imports are resolved against ``package``.
    """
    targets: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            targets.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            base = package[: len(package) - (node.level - 1)] if node.level else ()
            prefix = ".".join([*base, *([node.module] if node.module else [])])
            targets.update(f"{prefix}.{alias.name}" for alias in node.names)
    return frozenset(targets)


@cache
def import_targets(path: Path) -> frozenset[str]:
    package = path.relative_to(BACKEND_ROOT).with_suffix("").parts[:-1]
    return parse_import_targets(path.read_text(encoding="utf-8"), package)


def imports_of(package: str) -> list[tuple[Path, str]]:
    return [(path, target) for path in python_files(package) for target in import_targets(path)]


def top_level(target: str) -> str:
    return target.split(".", 1)[0]


def is_public_interface(target: str, module: str) -> bool:
    public = f"{module}.{PUBLIC_INTERFACE}"
    return target == public or target.startswith(f"{public}.")


def describe(path: Path, target: str) -> str:
    return f"{path.relative_to(BACKEND_ROOT)} imports {target}"


@pytest.mark.parametrize("package", [*MODULES, COMPOSITION_ROOT, SHARED])
def test_component_is_a_top_level_package(package: str) -> None:
    assert (BACKEND_ROOT / package / "__init__.py").is_file()


@pytest.mark.parametrize("package", [*MODULES, COMPOSITION_ROOT])
def test_modules_are_used_only_through_their_public_interface(package: str) -> None:
    violations = [
        describe(path, target)
        for path, target in imports_of(package)
        if top_level(target) in MODULES
        and top_level(target) != package
        and not is_public_interface(target, top_level(target))
    ]

    assert violations == []


@pytest.mark.parametrize("module", MODULES)
def test_modules_do_not_depend_on_composition_root(module: str) -> None:
    violations = [
        describe(path, target)
        for path, target in imports_of(module)
        if top_level(target) == COMPOSITION_ROOT
    ]

    assert violations == []


def test_shared_package_does_not_depend_on_modules_or_composition_root() -> None:
    forbidden = {*MODULES, COMPOSITION_ROOT}
    violations = [
        describe(path, target)
        for path, target in imports_of(SHARED)
        if top_level(target) in forbidden
    ]

    assert violations == []


def module_dependencies() -> dict[str, set[str]]:
    return {
        module: {
            top_level(target)
            for _, target in imports_of(module)
            if top_level(target) in MODULES and top_level(target) != module
        }
        for module in MODULES
    }


def test_module_dependencies_are_acyclic() -> None:
    graph = module_dependencies()

    try:
        tuple(TopologicalSorter(graph).static_order())
    except CycleError as error:  # pragma: no cover - only reached on violation
        pytest.fail(f"Module dependency cycle detected: {error.args[1]}")


@pytest.mark.parametrize("module", MODULES)
def test_module_depends_only_on_documented_modules(module: str) -> None:
    undocumented = module_dependencies()[module] - DOCUMENTED_DEPENDENCIES[module]

    assert undocumented == set(), f"{module} depends on undocumented modules {undocumented}"


@pytest.mark.parametrize("module", implemented_modules())
def test_implemented_module_follows_the_layer_file_convention(module: str) -> None:
    missing = [
        name
        for name in REQUIRED_LAYER_FILES
        if not (BACKEND_ROOT / module / f"{name}.py").is_file()
    ]

    assert missing == []


@pytest.mark.parametrize("module", implemented_modules())
def test_public_interface_exposes_no_persistence_types(module: str) -> None:
    public = import_module(f"{module}.{PUBLIC_INTERFACE}")
    exported = {name: getattr(public, name) for name in public.__all__}

    leaked = [
        name
        for name, value in exported.items()
        if inspect.isclass(value) and (issubclass(value, Base) or issubclass(value, Session))
    ]
    assert leaked == []


def test_each_table_is_owned_by_exactly_one_business_module() -> None:
    for module in implemented_modules():
        import_module(f"{module}.models")

    owners: dict[str, set[str]] = {}
    for mapper in Base.registry.mappers:
        for table in mapper.tables:
            owners.setdefault(table.name, set()).add(top_level(mapper.class_.__module__))

    assert owners, "no persistence models found"
    for table_name, modules in owners.items():
        expected = {TABLE_OWNERS[table_name]}
        assert modules == expected, f"table {table_name} is mapped in {sorted(modules)}"


@pytest.mark.parametrize("module", implemented_modules())
def test_api_layer_does_not_access_persistence_directly(module: str) -> None:
    forbidden_internal = {f"{module}.{name}" for name in DATA_ACCESS_LAYER}
    violations = [
        describe(path, target)
        for layer in API_LAYER
        if (path := BACKEND_ROOT / module / f"{layer}.py").is_file()
        for target in import_targets(path)
        if any(target == f or target.startswith(f"{f}.") for f in forbidden_internal)
        or (top_level(target) == "sqlalchemy" and target.rsplit(".", 1)[-1] in SQL_CONSTRUCTS)
    ]

    assert violations == []


@pytest.mark.parametrize("module", implemented_modules())
def test_service_layer_is_independent_of_http(module: str) -> None:
    violations = [
        describe(path, target)
        for layer in SERVICE_LAYER
        if (path := BACKEND_ROOT / module / f"{layer}.py").is_file()
        for target in import_targets(path)
        if top_level(target) in {"fastapi", "starlette"}
    ]

    assert violations == []


def test_import_resolution_covers_supported_import_forms() -> None:
    """Guards the checker itself so that boundary violations cannot slip through."""
    source = (
        "import identity.repository\n"
        "from identity import public\n"
        "from identity.public import UserSummary\n"
        "from .repository import JobRepository\n"
        "from ..applications import models\n"
    )

    targets = parse_import_targets(source, package=("jobs",))

    assert targets == {
        "identity.repository",
        "identity.public",
        "identity.public.UserSummary",
        "jobs.repository.JobRepository",
        "applications.models",
    }
