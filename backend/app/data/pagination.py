from typing import Any

from psycopg import sql
from psycopg.rows import dict_row

from app.data.database import connection
from app.jobs import Pagination


def fetch_page(
    matches: sql.Composable, params: list, pagination: Pagination
) -> tuple[list[dict[str, Any]], int]:
    # Keep both the count and rows in one snapshot, including beyond the last page.
    query = sql.SQL("""
        WITH matches AS ({})
        SELECT totals.total, page.*
        FROM (SELECT count(*) AS total FROM matches) totals
        LEFT JOIN (
            SELECT * FROM matches ORDER BY created_at DESC, id DESC
            LIMIT %s OFFSET %s
        ) page ON true
        ORDER BY page.created_at DESC, page.id DESC
    """).format(matches)
    offset = (pagination.page - 1) * pagination.page_size
    max_bigint = 2**63 - 1
    values = [*params, min(pagination.page_size, max_bigint), min(offset, max_bigint)]
    with connection() as db, db.cursor(row_factory=dict_row) as cursor:
        rows = cursor.execute(query, values).fetchall()
    return [row for row in rows if row["id"] is not None], rows[0]["total"]
