"""Keep production imports aligned with the documented business-module boundaries."""

import ast
from graphlib import TopologicalSorter
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
MODULES = {"identity", "jobs", "applications"}


def imported_names(source: Path):
    for node in ast.walk(ast.parse(source.read_text(), filename=str(source))):
        if isinstance(node, ast.Import):
            yield from (alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and not node.level:
            yield from (f"{node.module}.{alias.name}" for alias in node.names)


def test_business_dependencies_use_public_interfaces_and_are_acyclic():
    dependencies = {module: set() for module in MODULES}
    for module in MODULES:
        assert (BACKEND / module / "public.py").is_file(), module
    for owner in sorted(MODULES | {"shared"}):
        for source in (BACKEND / owner).rglob("*.py"):
            for name in imported_names(source):
                target = name.partition(".")[0]
                if target not in MODULES or target == owner:
                    continue
                assert owner != "shared", f"{source.name} imports business code {name}"
                interface = f"{target}.public"
                assert name == interface or name.startswith(interface + "."), (
                    f"{source.relative_to(BACKEND)} imports {name} outside {interface}"
                )
                dependencies[owner].add(target)

    # Raises CycleError with the cycle's members if a reverse dependency is added.
    tuple(TopologicalSorter(dependencies).static_order())
