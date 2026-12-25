import asyncio

import psycopg


async def database_available() -> bool:
    """Probe the configured database with a fresh connection on each request."""
    try:
        async with asyncio.timeout(5):
            async with await psycopg.AsyncConnection.connect(
                connect_timeout=3, autocommit=True
            ) as connection:
                await connection.execute("SELECT 1")
    except (psycopg.Error, TimeoutError):
        return False
    return True
