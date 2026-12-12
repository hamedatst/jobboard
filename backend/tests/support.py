"""Test doubles and constants shared across backend tests."""

# Nothing listens on the discard port, so connections fail quickly without a real database.
UNREACHABLE_DATABASE_URL = "postgresql://jobboard:not-a-real-secret@127.0.0.1:9/jobboard"


class FakeDatabaseAvailability:
    """Stand-in for the health repository with a switchable result."""

    def __init__(self, available: bool) -> None:
        self.available = available

    def is_database_available(self) -> bool:
        return self.available
