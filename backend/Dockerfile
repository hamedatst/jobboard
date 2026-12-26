FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY pyproject.toml alembic.ini main.py ./
COPY alembic ./alembic
COPY composition ./composition
COPY shared ./shared
COPY identity ./identity
COPY jobs ./jobs
COPY applications ./applications

RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir . \
    && adduser --disabled-password --gecos "" appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
