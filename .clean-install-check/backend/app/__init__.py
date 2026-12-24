"""Composition root of the JobBoard backend.

Starts the FastAPI application, owns its lifecycle (database engine), registers
the HTTP routes of the business modules and answers the health check. It
contains no business logic.
"""
