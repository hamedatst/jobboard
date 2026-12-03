from psycopg import sql
from psycopg.rows import class_row

from app.data.database import transaction
from app.pagination import PageQuery


def page_rows[T](query: PageQuery, columns: sql.SQL, source: sql.Composable,
                 params: dict, row_type: type[T]) -> tuple[list[T], int]:
    ordering = sql.SQL("created_at DESC, id DESC") if query.sort == "newest" else sql.SQL("created_at ASC, id ASC")
    with transaction() as conn:
        # Count and rows must describe the same snapshot, including on an empty last page.
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        total = conn.execute(sql.SQL("SELECT count(*) FROM {}").format(source), params).fetchone()[0]
        with conn.cursor(row_factory=class_row(row_type)) as cur:
            items = cur.execute(
                sql.SQL("SELECT {} FROM {} ORDER BY {} LIMIT %(limit)s OFFSET %(offset)s").format(columns, source, ordering),
                {**params, "limit": query.page_size, "offset": (query.page - 1) * query.page_size},
            ).fetchall()
    return items, total
