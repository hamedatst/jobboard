from psycopg import Connection, sql

from shared.database import connect
from shared.pagination import Page, Pagination

from .types import Application, Status, Submission


def insert(
    db: Connection, job_id: int, candidate_id: int, body: Submission
) -> Application | None:
    row = db.execute(
        """INSERT INTO applications (job_id, candidate_id, cover_letter, resume_url)
           VALUES (%s, %s, %s, %s)
           ON CONFLICT (job_id, candidate_id) DO NOTHING RETURNING *""",
        (job_id, candidate_id, body.cover_letter, body.resume_url),
    ).fetchone()
    return Application(**row) if row else None


def for_candidate(candidate_id: int, paging: Pagination) -> Page[Application]:
    return _list("candidate_id", candidate_id, paging)


def for_job(job_id: int, paging: Pagination) -> Page[Application]:
    return _list("job_id", job_id, paging)


def _list(column: str, resource_id: int, paging: Pagination) -> Page[Application]:
    scope = sql.SQL(" FROM applications WHERE {} = %s").format(sql.Identifier(column))
    with connect() as db:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        total = db.execute(
            sql.SQL("SELECT count(*) AS total") + scope, (resource_id,)
        ).fetchone()["total"]
        offset = (paging.page - 1) * paging.page_size
        items = []
        if offset < total:
            query = (
                sql.SQL("SELECT *")
                + scope
                + sql.SQL(" ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s")
            )
            rows = db.execute(
                query, (resource_id, min(total, paging.page_size), offset)
            )
            items = [Application(**row) for row in rows]
    return Page[Application](
        items=items, page=paging.page, page_size=paging.page_size, total=total
    )


def job_for_application(application_id: int) -> int | None:
    with connect() as db:
        row = db.execute(
            "SELECT job_id FROM applications WHERE id = %s", (application_id,)
        ).fetchone()
        return row["job_id"] if row else None


def update_status(application_id: int, job_id: int, status: Status) -> Application:
    with connect() as db:
        row = db.execute(
            """UPDATE applications SET status = %s, updated_at = clock_timestamp()
               WHERE id = %s AND job_id = %s RETURNING *""",
            (status.value, application_id, job_id),
        ).fetchone()
        return Application(**row)
