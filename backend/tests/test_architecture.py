"""Static checks of the modular monolith boundaries.

See docs/architecture-modular-monolith.md, sections 3 and 4:

* the modules ``identity``, ``jobs`` and ``applications`` are top-level packages;
* other modules and the composition root (``app``) import a module only through
  its public interface ``<module>.public``;
* ``shared`` depends on neither the modules nor the composition root;
* modules do not depend on the composition root;
* dependencies between modules contain no cycle.
"""

import ast
from functools import cache
from graphlib import CycleError, TopologicalSorter
from pathlib import Path

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
MODULES = ("identity", "jobs", "applications")
COMPOSITION_ROOT = "app"
SHARED = "shared"
PUBLIC_INTERFACE = "public"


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


def test_module_dependencies_are_acyclic() -> None:
    graph = {
        module: {
            top_level(target)
            for _, target in imports_of(module)
            if top_level(target) in MODULES and top_level(target) != module
        }
        for module in MODULES
    }

    try:
        tuple(TopologicalSorter(graph).static_order())
    except CycleError as error:  # pragma: no cover - only reached on violation
        pytest.fail(f"Module dependency cycle detected: {error.args[1]}")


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
