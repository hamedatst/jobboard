from psycopg import sql
from psycopg.rows import dict_row

from app.applications import (
    Applicant,
    Application,
    ApplicationStatus,
    CandidatePage,
    Submission,
)
from app.data.database import connection
from app.data.pagination import fetch_page
from app.jobs import Pagination, Status


def insert_if_published(
    job_id: int, candidate_id: int, body: Submission
) -> tuple[Status | None, Application | None]:
    # FOR SHARE conflicts with a job status change until the insert statement commits.
    # The unique constraint arbitrates concurrent submissions for the same pair.
    with connection() as db, db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(
            """WITH target AS (
                   SELECT id, status FROM jobs WHERE id = %s FOR SHARE
               ), inserted AS (
                   INSERT INTO applications (job_id, candidate_id, cover_letter, resume_url)
                   SELECT id, %s, %s, %s FROM target WHERE status = 'Published'
                   ON CONFLICT (job_id, candidate_id) DO NOTHING
                   RETURNING *
               )
               SELECT target.status AS job_status, inserted.*
               FROM target LEFT JOIN inserted ON true""",
            (job_id, candidate_id, body.cover_letter, body.resume_url),
        ).fetchone()
    if row is None:
        return None, None
    application = Application.model_validate(row) if row["id"] is not None else None
    return row["job_status"], application


def for_candidate(candidate_id: int, pagination: Pagination) -> CandidatePage:
    rows, total = fetch_page(
        sql.SQL("""SELECT a.*, j.title AS job_title
                   FROM applications a JOIN jobs j ON j.id = a.job_id
                   WHERE a.candidate_id = %s"""),
        [candidate_id],
        pagination,
    )
    return CandidatePage(items=rows, total=total, **pagination.model_dump())


def for_job(
    job_id: int, employer_id: int, pagination: Pagination
) -> tuple[list[Applicant], int]:
    rows, total = fetch_page(
        sql.SQL("""SELECT a.*, u.email AS candidate_email
                   FROM applications a
                   JOIN jobs j ON j.id = a.job_id
                   JOIN users u ON u.id = a.candidate_id
                   WHERE a.job_id = %s AND j.employer_id = %s"""),
        [job_id, employer_id],
        pagination,
    )
    return [Applicant.model_validate(row) for row in rows], total


def employer_for(application_id: int) -> int | None:
    with connection() as db:
        row = db.execute(
            """SELECT j.employer_id FROM applications a JOIN jobs j ON j.id = a.job_id
               WHERE a.id = %s""",
            (application_id,),
        ).fetchone()
        return row[0] if row else None


def update_status(
    application_id: int, employer_id: int, status: ApplicationStatus
) -> Application | None:
    with connection() as db, db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(
            """UPDATE applications AS a SET status = %s, updated_at = clock_timestamp()
               FROM jobs AS j
               WHERE a.id = %s AND a.job_id = j.id AND j.employer_id = %s
               RETURNING a.*""",
            (status, application_id, employer_id),
        ).fetchone()
        return Application.model_validate(row) if row else None
