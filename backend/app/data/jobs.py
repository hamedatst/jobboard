from psycopg import sql
from psycopg.rows import dict_row

from app.data.database import connection
from app.data.pagination import fetch_page
from app.jobs import Job, JobCreate, JobPage, JobUpdate, Pagination, Search


def insert(employer_id: int, fields: JobCreate) -> Job:
    with connection() as db, db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(
            """INSERT INTO jobs (employer_id, title, company_name, description, location,
                                 work_mode, employment_type)
               VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING *""",
            (
                employer_id,
                fields.title,
                fields.company_name,
                fields.description,
                fields.location,
                fields.work_mode,
                fields.employment_type,
            ),
        ).fetchone()
        return Job.model_validate(row)


def find(job_id: int) -> Job | None:
    with connection() as db, db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute("SELECT * FROM jobs WHERE id = %s", (job_id,)).fetchone()
        return Job.model_validate(row) if row else None


def update(job_id: int, employer_id: int, fields: JobUpdate) -> Job | None:
    # Only write supplied fields, so a concurrent edit cannot undo a closure.
    changes = fields.model_dump(exclude_unset=True)
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = %s").format(sql.Identifier(name)) for name in changes
    )
    query = sql.SQL(
        """UPDATE jobs SET {}, updated_at = clock_timestamp()
           WHERE id = %s AND employer_id = %s RETURNING *"""
    ).format(assignments)
    with connection() as db, db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(query, (*changes.values(), job_id, employer_id)).fetchone()
        return Job.model_validate(row) if row else None


def published(filters: Search) -> JobPage:
    conditions = [sql.SQL("status = 'Published'")]
    params = []
    if filters.q:
        conditions.append(
            sql.SQL(
                "(strpos(lower(title), lower(%s)) > 0 OR strpos(lower(company_name), lower(%s)) > 0)"
            )
        )
        params.extend([filters.q, filters.q])
    if filters.location:
        conditions.append(sql.SQL("strpos(lower(location), lower(%s)) > 0"))
        params.append(filters.location)
    if filters.work_mode:
        conditions.append(sql.SQL("work_mode = %s"))
        params.append(filters.work_mode)
    if filters.employment_type:
        conditions.append(sql.SQL("employment_type = %s"))
        params.append(filters.employment_type)
    return _page(sql.SQL(" AND ").join(conditions), params, filters)


def owned(employer_id: int, pagination: Pagination) -> JobPage:
    return _page(sql.SQL("employer_id = %s"), [employer_id], pagination)


def _page(where: sql.Composable, params: list, pagination: Pagination) -> JobPage:
    matches = sql.SQL("SELECT * FROM jobs WHERE {}").format(where)
    rows, total = fetch_page(matches, params, pagination)
    return JobPage(
        items=rows, total=total, page=pagination.page, page_size=pagination.page_size
    )
