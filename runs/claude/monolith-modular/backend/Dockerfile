# syntax=docker/dockerfile:1

# ---- Base: Python runtime, dependencies and application source ----
FROM python:3.12-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY . .

# ---- Test: adds development tooling and runs the backend test suite ----
# docker build --target test -t jobboard-backend-test ./backend
# docker run --rm jobboard-backend-test
FROM base AS test

RUN pip install -r requirements-dev.txt

CMD ["python", "-m", "pytest"]

# ---- Runtime (default target, used by Docker Compose) ----
FROM base AS runtime

RUN useradd --system --user-group --uid 10001 --no-create-home jobboard

USER jobboard

EXPOSE 8000

ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
