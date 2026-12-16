import psycopg
from psycopg import sql
from psycopg.rows import class_row

from app.applications import Applicant, ApplicantPage, Application, ApplicationStatus, Submission, TrackedApplication
from app.data.database import transaction
from app.data.pagination import page_rows
from app.pagination import Page, PageQuery


def lock_job_status(conn: psycopg.Connection, job_id: int) -> str | None:
    # SHARE allows concurrent submissions but conflicts with a job status update.
    row = conn.execute("SELECT status FROM jobs WHERE id = %s FOR SHARE", (job_id,)).fetchone()
    return row[0] if row else None


def insert_application(conn: psycopg.Connection, job_id: int, candidate_id: int, form: Submission) -> Application | None:
    with conn.cursor(row_factory=class_row(Application)) as cur:
        return cur.execute(
            """
            INSERT INTO applications (job_id, candidate_id, cover_letter, resume_url)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (job_id, candidate_id) DO NOTHING RETURNING *
            """,
            (job_id, candidate_id, form.cover_letter, str(form.resume_url) if form.resume_url else None),
        ).fetchone()


def for_candidate(candidate_id: int, query: PageQuery) -> Page[TrackedApplication]:
    items, total = page_rows(
        query, sql.SQL("a.*, j.title AS job_title, j.status AS job_status"),
        sql.SQL("applications a JOIN jobs j ON j.id = a.job_id WHERE a.candidate_id = %(candidate)s"),
        {"candidate": candidate_id}, TrackedApplication,
    )
    return Page[TrackedApplication].from_rows(query, items, total)


def for_employer(job_id: int, employer_id: int, title: str, query: PageQuery) -> ApplicantPage:
    items, total = page_rows(
        query, sql.SQL("a.*, u.email AS candidate_email"),
        sql.SQL("applications a JOIN users u ON u.id = a.candidate_id JOIN jobs j ON j.id = a.job_id "
                "WHERE a.job_id = %(job)s AND j.employer_id = %(owner)s"),
        {"job": job_id, "owner": employer_id}, Applicant,
    )
    return ApplicantPage.from_rows(query, items, total, job_title=title)


def update_owned_status(application_id: int, employer_id: int, status: ApplicationStatus) -> Application | None:
    with transaction(row_factory=class_row(Application)) as conn:
        return conn.execute(
            """
            UPDATE applications a SET status = %s, updated_at = statement_timestamp()
            FROM jobs j WHERE a.id = %s AND j.id = a.job_id AND j.employer_id = %s
            RETURNING a.*
            """,
            (status, application_id, employer_id),
        ).fetchone()


def exists(application_id: int) -> bool:
    with transaction() as conn:
        return conn.execute("SELECT 1 FROM applications WHERE id = %s", (application_id,)).fetchone() is not None
