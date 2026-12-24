"""The README stays complete and consistent with the code (NFR-07, architecture §9).

These checks cover what the README must document: setup, configuration, database
initialisation, the event catalogue, the API and the testing commands. They also check that
every link and anchor resolves.
"""

import os
import re
from collections import Counter
from pathlib import Path

import pytest

from tests.conftest import REQUIRED_COMPOSE_SERVICES, ROOT

README = ROOT / "README.md"
DOCUMENTS = [README, *sorted((ROOT / "docs" / "milestones").glob("*.md"))]
LINK = re.compile(r"(?<!!)\[[^\]]+\]\(([^)\s]+)\)")
REQUIRED_SECTIONS = [
    "Architecture",
    "Prerequisites",
    "Configuration",
    "Build and start",
    "Database initialization",
    "Health check",
    "Messaging and event catalogue",
    "Testing and static checks",
    "Frontend smoke-test procedure (manual, repeatable)",
    "End-to-end smoke test (automated)",
    "Technical decisions",
]


def headings(document: Path) -> list[str]:
    text = re.sub(r"```.*?```", "", document.read_text(), flags=re.S)
    return [match[1].strip() for match in re.finditer(r"^#{1,6} (.+)$", text, re.M)]


def slug(heading: str) -> str:
    """GitHub's anchor for a heading."""
    text = re.sub(r"[`*_]", "", heading).strip().lower()
    return re.sub(r"[^\w\- ]", "", text).replace(" ", "-")


def anchors(document: Path) -> set[str]:
    seen: Counter[str] = Counter()
    result = set()
    for heading in headings(document):
        base = slug(heading)
        result.add(base if not seen[base] else f"{base}-{seen[base]}")
        seen[base] += 1
    return result


def readme() -> str:
    return README.read_text()


@pytest.mark.parametrize("document", DOCUMENTS, ids=lambda path: path.name)
def test_links_and_anchors_resolve(document: Path) -> None:
    broken = []
    for target in LINK.findall(document.read_text()):
        if target.startswith(("http://", "https://", "mailto:")):
            continue
        path, _, anchor = target.partition("#")
        linked = (document.parent / path).resolve() if path else document
        missing_anchor = bool(anchor) and linked.suffix == ".md" and anchor not in anchors(linked)
        if not linked.exists() or missing_anchor:
            broken.append(target)

    assert broken == []


def test_the_readme_has_every_required_section() -> None:
    present = headings(README)

    assert [section for section in REQUIRED_SECTIONS if section not in present] == []


def test_the_readme_documents_every_srs_endpoint() -> None:
    srs = (ROOT / "docs" / "SRS.md").read_text()
    endpoints = re.findall(r"^\| (GET|POST|PATCH) \| (/api/\S+) \|", srs, re.M)
    text = readme()

    assert len(endpoints) == 13
    missing = [
        f"{method} {path}"
        for method, path in endpoints
        if not re.search(rf"{method}\s+(?:\|\s*)?`?{re.escape(path)}`", text)
    ]
    assert missing == []


def test_the_readme_documents_every_configuration_variable() -> None:
    variables = [
        line.split("=", 1)[0]
        for line in (ROOT / ".env.example").read_text().splitlines()
        if line and not line.startswith("#")
    ]
    text = readme()

    assert [name for name in variables if f"`{name}`" not in text and f"{name}`" not in text] == []


def test_the_readme_documents_every_event_and_compose_service() -> None:
    text = readme()
    events = ["user.registered", "job.created", "job.updated", "job.closed"]

    assert [event for event in events if f"`{event}`" not in text] == []
    assert [service for service in REQUIRED_COMPOSE_SERVICES if f"`{service}`" not in text] == []


def test_documented_scripts_exist_and_are_executable() -> None:
    text = readme()

    for script in ("scripts/run-checks.sh", "system-tests/smoke_test.py"):
        assert script in text, script
        assert os.access(ROOT / script, os.X_OK), script


def test_the_check_script_covers_every_python_component() -> None:
    script = (ROOT / "scripts" / "run-checks.sh").read_text()
    listed = re.search(r'^PY_COMPONENTS="([^"]+)"', script, re.M)
    projects = [*ROOT.glob("*/pyproject.toml"), *ROOT.glob("services/*/pyproject.toml")]
    components = {path.parent.relative_to(ROOT).as_posix() for path in projects}

    assert listed is not None
    assert set(listed[1].split()) == components
