"""Install the identity schema on both fresh databases and retained M1 volumes."""

from pathlib import Path

from shared.database import connect


def initialize():
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(71001)")
        db.execute(Path(__file__).with_name("schema.sql").read_text())


if __name__ == "__main__":
    initialize()
