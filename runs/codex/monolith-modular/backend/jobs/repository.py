from psycopg import Connection, sql

from shared.database import connect

from .types import Job, JobFields, JobPage, JobUpdate, Pagination, Search, Status


def create(employer_id: int, fields: JobFields) -> Job:
    with connect() as db:
        row = db.execute(
            """INSERT INTO jobs (employer_id, title, company_name, description, location, work_mode, employment_type)
               VALUES (%(employer_id)s, %(title)s, %(company_name)s, %(description)s, %(location)s,
                       %(work_mode)s, %(employment_type)s) RETURNING *""",
            {"employer_id": employer_id, **fields.model_dump(mode="json")},
        ).fetchone()
        return Job(**row)


def get(job_id: int) -> Job | None:
    with connect() as db:
        row = db.execute("SELECT * FROM jobs WHERE id = %s", (job_id,)).fetchone()
        return Job(**row) if row else None


def update(job_id: int, employer_id: int, changes: JobUpdate) -> Job | None:
    fields = changes.model_dump(mode="json", exclude_unset=True)
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = %s").format(sql.Identifier(name)) for name in fields
    )
    query = sql.SQL(
        "UPDATE jobs SET {}, updated_at = clock_timestamp() "
        "WHERE id = %s AND employer_id = %s RETURNING *"
    ).format(assignments)
    with connect() as db:
        row = db.execute(query, (*fields.values(), job_id, employer_id)).fetchone()
        return Job(**row) if row else None


def _page(where: sql.SQL, params: list, paging: Pagination) -> JobPage:
    with connect() as db:
        # Count and slice must observe the same set, including an out-of-range page.
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        total = db.execute(
            sql.SQL("SELECT count(*) AS total FROM jobs WHERE ") + where, params
        ).fetchone()["total"]
        offset = (paging.page - 1) * paging.page_size
        items = []
        if offset < total:
            query = (
                sql.SQL("SELECT * FROM jobs WHERE ")
                + where
                + sql.SQL(" ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s")
            )
            rows = db.execute(
                query, [*params, min(paging.page_size, total), offset]
            ).fetchall()
            items = [Job(**row) for row in rows]
        return JobPage(
            items=items, total=total, page=paging.page, page_size=paging.page_size
        )


def search(filters: Search) -> JobPage:
    clauses = ["status = 'Published'"]
    params = []
    if filters.q:
        clauses.append(
            "(strpos(lower(title), lower(%s)) > 0 OR strpos(lower(company_name), lower(%s)) > 0)"
        )
        params.extend([filters.q, filters.q])
    if filters.location:
        clauses.append("strpos(lower(location), lower(%s)) > 0")
        params.append(filters.location)
    if filters.work_mode:
        clauses.append("work_mode = %s")
        params.append(filters.work_mode.value)
    if filters.employment_type:
        clauses.append("employment_type = %s")
        params.append(filters.employment_type.value)
    return _page(sql.SQL(" AND ".join(clauses)), params, filters)


def for_employer(employer_id: int, paging: Pagination) -> JobPage:
    return _page(sql.SQL("employer_id = %s"), [employer_id], paging)


def locked_status(job_id: int, transaction: Connection) -> Status | None:
    row = transaction.execute(
        "SELECT status FROM jobs WHERE id = %s FOR SHARE", (job_id,)
    ).fetchone()
    return Status(row["status"]) if row else None


def job_titles(job_ids: set[int]) -> dict[int, str]:
    if not job_ids:
        return {}
    with connect() as db:
        rows = db.execute(
            "SELECT id, title FROM jobs WHERE id = ANY(%s)", (list(job_ids),)
        )
        return {row["id"]: row["title"] for row in rows}
