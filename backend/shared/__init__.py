"""Shared technical infrastructure for the JobBoard modular monolith.

Contains only cross-cutting technical code (configuration, database session
handling, shared error primitives, pagination types, and auth principal shape).
Must not contain business rules or module persistence models.
"""
