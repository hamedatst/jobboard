FROM ghcr.io/astral-sh/uv:0.13.6 AS uv
FROM python:3.12-slim
COPY --from=uv /uv /usr/local/bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/app/.venv/bin:$PATH"
WORKDIR /app
COPY pyproject.toml uv.lock ./
ARG EXTRA=service
RUN uv sync --locked --no-dev --extra "$EXTRA" --no-install-project --no-cache
COPY shared/ ./shared/
ARG COMPONENT
COPY ${COMPONENT}/ ./component/
USER 65534:65534
EXPOSE 8000
CMD ["uvicorn", "component.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers"]
