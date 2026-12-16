from uuid import UUID

import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from shared.job_events import JobEvent

from .models import CreateJob, JobPage, Pagination, Search, StoredJob


def connect():
    return psycopg.connect(connect_timeout=2, row_factory=dict_row)


def find(db, job_id: UUID, *, lock=False) -> StoredJob | None:
    statement = "SELECT * FROM jobs WHERE id = %s"
    if lock:
        statement += " FOR UPDATE"
    row = db.execute(statement, (job_id,)).fetchone()
    return StoredJob(**row) if row else None


def insert(db, employer_id: UUID, details: CreateJob) -> StoredJob:
    row = db.execute(
        """INSERT INTO jobs (employer_id,title,company_name,description,location,work_mode,employment_type)
           VALUES (%(owner)s,%(title)s,%(company_name)s,%(description)s,%(location)s,%(work_mode)s,%(employment_type)s)
           RETURNING *""",
        {"owner": employer_id, **details.model_dump()},
    ).fetchone()
    return StoredJob(**row)


def update(db, job_id: UUID, changes: dict) -> StoredJob:
    fields = sql.SQL(", ").join(
        sql.SQL("{} = %s").format(sql.Identifier(key)) for key in changes
    )
    row = db.execute(
        sql.SQL("""
        UPDATE jobs SET {}, updated_at = clock_timestamp(), revision = revision + 1
        WHERE id = %s RETURNING *
    """).format(fields),
        (*changes.values(), job_id),
    ).fetchone()
    return StoredJob(**row)


def enqueue(db, event: JobEvent):
    db.execute(
        "INSERT INTO job_outbox (payload) VALUES (%s)",
        (Jsonb(event.model_dump(mode="json")),),
    )


def list_jobs(paging: Pagination, where: str, values: list) -> JobPage:
    offset = (paging.page - 1) * paging.page_size
    with connect() as db:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        total = db.execute(
            "SELECT count(*) AS total FROM jobs WHERE " + where, values
        ).fetchone()["total"]
        rows = []
        if offset < total:
            rows = db.execute(
                "SELECT * FROM jobs WHERE "
                + where
                + " ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s",
                [*values, min(total, paging.page_size), offset],
            ).fetchall()
    return JobPage(
        page=paging.page, page_size=paging.page_size, total=total, items=rows
    )


def search(filters: Search) -> JobPage:
    clauses = ["status = 'Published'"]
    values = []
    if filters.q:
        clauses.append(
            "(strpos(lower(title), lower(%s)) > 0 OR strpos(lower(company_name), lower(%s)) > 0)"
        )
        values.extend([filters.q, filters.q])
    if filters.location:
        clauses.append("strpos(lower(location), lower(%s)) > 0")
        values.append(filters.location)
    if filters.work_mode:
        clauses.append("work_mode = %s")
        values.append(filters.work_mode)
    if filters.employment_type:
        clauses.append("employment_type = %s")
        values.append(filters.employment_type)
    return list_jobs(filters, " AND ".join(clauses), values)


def owned(employer_id: UUID, paging: Pagination) -> JobPage:
    return list_jobs(paging, "employer_id = %s", [employer_id])
