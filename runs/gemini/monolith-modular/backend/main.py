"""ASGI entrypoint for the JobBoard modular monolith backend."""

from composition.app import create_app

app = create_app()
