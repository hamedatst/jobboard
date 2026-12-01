import psycopg
from psycopg import sql
from psycopg.rows import class_row

from app.jobs import Job, JobCreate, JobPage, JobPatch, JobSearch, PageQuery


def insert_job(employer_id: int, posting: JobCreate) -> Job:
    with psycopg.connect(row_factory=class_row(Job)) as conn:
        return conn.execute(
            """
            INSERT INTO jobs (employer_id, title, company_name, description, location, work_mode, employment_type, status)
            VALUES (%(employer_id)s, %(title)s, %(company_name)s, %(description)s, %(location)s,
                    %(work_mode)s, %(employment_type)s, %(status)s)
            RETURNING *
            """,
            {**posting.model_dump(), "employer_id": employer_id},
        ).fetchone()


def find_job(job_id: int) -> Job | None:
    with psycopg.connect(row_factory=class_row(Job)) as conn:
        return conn.execute("SELECT * FROM jobs WHERE id = %s", (job_id,)).fetchone()


def update_owned_job(job_id: int, employer_id: int, patch: JobPatch) -> Job | None:
    changes = patch.model_dump(exclude_unset=True)
    assignments = sql.SQL(", ").join(
        sql.SQL("{} = {}").format(sql.Identifier(field), sql.Placeholder(field)) for field in changes
    )
    with psycopg.connect(row_factory=class_row(Job)) as conn:
        return conn.execute(
            sql.SQL("UPDATE jobs SET {}, updated_at = statement_timestamp() "
                    "WHERE id = %(id)s AND employer_id = %(owner)s RETURNING *").format(assignments),
            {**changes, "id": job_id, "owner": employer_id},
        ).fetchone()


def _read_page(query: PageQuery, where: sql.Composable, params: dict) -> JobPage:
    ordering = sql.SQL("created_at DESC, id DESC") if query.sort == "newest" else sql.SQL("created_at ASC, id ASC")
    with psycopg.connect() as conn:
        # Count and rows must describe the same snapshot, including on an empty last page.
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        total = conn.execute(sql.SQL("SELECT count(*) FROM jobs WHERE {}").format(where), params).fetchone()[0]
        with conn.cursor(row_factory=class_row(Job)) as cur:
            items = cur.execute(
                sql.SQL("SELECT * FROM jobs WHERE {} ORDER BY {} LIMIT %(limit)s OFFSET %(offset)s").format(where, ordering),
                {**params, "limit": query.page_size, "offset": (query.page - 1) * query.page_size},
            ).fetchall()
    return JobPage(items=items, page=query.page, page_size=query.page_size, total=total,
                   total_pages=(total + query.page_size - 1) // query.page_size)


def search_published(query: JobSearch) -> JobPage:
    clauses = [sql.SQL("status = 'Published'")]
    if query.q:
        clauses.append(sql.SQL("(strpos(lower(title), lower(%(q)s)) > 0 OR "
                               "strpos(lower(company_name), lower(%(q)s)) > 0)"))
    if query.location:
        clauses.append(sql.SQL("strpos(lower(location), lower(%(location)s)) > 0"))
    if query.work_mode:
        clauses.append(sql.SQL("work_mode = %(work_mode)s"))
    if query.employment_type:
        clauses.append(sql.SQL("employment_type = %(employment_type)s"))
    return _read_page(query, sql.SQL(" AND ").join(clauses), query.model_dump())


def list_owned(employer_id: int, query: PageQuery) -> JobPage:
    return _read_page(query, sql.SQL("employer_id = %(owner)s"), {"owner": employer_id})
