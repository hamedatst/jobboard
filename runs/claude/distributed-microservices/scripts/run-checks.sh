#!/usr/bin/env sh
# Runs every automated check that does not need running containers:
#   * Python services and gateway: ruff (lint + format), mypy (strict), pytest
#   * System tests: architecture, configuration, container and documentation checks, the
#     cross-service event contract, and tests of the end-to-end smoke test (same tools)
#   * Frontend: ESLint, Prettier, Vitest, TypeScript + production build
#   * Docker Compose: static configuration validation (when Docker Compose is installed)
#
# Usage: scripts/run-checks.sh            (from the repository root)
# Environment:
#   PYTHON     Python 3.12 interpreter used to create the virtual environment (default: python3.12)
#   VENV_DIR   virtual environment location (default: .venv)
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
PYTHON=${PYTHON:-python3.12}
VENV_DIR=${VENV_DIR:-"$ROOT/.venv"}
PY_COMPONENTS="services/identity services/jobs services/applications gateway system-tests"

step() { printf '\n==> %s\n' "$1"; }

step "Preparing Python virtual environment ($VENV_DIR)"
if [ ! -x "$VENV_DIR/bin/python" ]; then
  "$PYTHON" -m venv "$VENV_DIR"
fi
for component in $PY_COMPONENTS; do
  "$VENV_DIR/bin/pip" install --quiet --disable-pip-version-check -r "$ROOT/$component/requirements-dev.txt"
done

for component in $PY_COMPONENTS; do
  step "Checking $component"
  (
    cd "$ROOT/$component"
    "$VENV_DIR/bin/ruff" check .
    "$VENV_DIR/bin/ruff" format --check .
    "$VENV_DIR/bin/mypy"
    "$VENV_DIR/bin/python" -m pytest -q
  )
done

step "Checking frontend"
(
  cd "$ROOT/frontend"
  npm ci --no-audit --no-fund
  npm run lint
  npm run format:check
  npm test
  npm run build
)

step "Validating Docker Compose configuration"
if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  COMPOSE=""
fi
if [ -n "$COMPOSE" ]; then
  (cd "$ROOT" && $COMPOSE --env-file .env.example config --quiet)
  echo "docker-compose.yml is valid"
else
  echo "Docker Compose not found; skipped"
fi

step "All checks passed"
