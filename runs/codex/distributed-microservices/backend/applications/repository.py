from time import monotonic, sleep
from uuid import UUID

import psycopg
from psycopg.rows import dict_row

from shared.pagination import Pagination

from .models import Status, Submission


class ProjectionUnavailable(Exception):
    pass


def connect():
    return psycopg.connect(connect_timeout=2, row_factory=dict_row)


def await_projection(db, candidate_id: UUID | None = None):
    # READ COMMITTED takes a fresh snapshot on each poll. now() is the start of
    # this transaction, on the same Compose host clock as the Jobs database.
    deadline = monotonic() + 2
    while True:
        ready = db.execute(
            """
            SELECT EXISTS (SELECT 1 FROM job_feed_progress WHERE through_time >= now())
               AND (%(candidate)s::uuid IS NULL OR EXISTS (
                    SELECT 1 FROM candidate_read_model WHERE candidate_id = %(candidate)s
               )) AS ready
        """,
            {"candidate": candidate_id},
        ).fetchone()["ready"]
        if ready:
            return
        if monotonic() >= deadline:
            raise ProjectionUnavailable()
        sleep(0.05)


def job(db, job_id: UUID, *, lock=False):
    query = "SELECT employer_id, status, title FROM job_read_model WHERE job_id = %s"
    return db.execute(query + (" FOR SHARE" if lock else ""), (job_id,)).fetchone()


def insert(db, job_id: UUID, candidate_id: UUID, details: Submission):
    return db.execute(
        """
        INSERT INTO applications (job_id, candidate_id, cover_letter, resume_url)
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (job_id, candidate_id) DO NOTHING RETURNING *
    """,
        (job_id, candidate_id, details.cover_letter, details.resume_url),
    ).fetchone()


def review_target(db, application_id: UUID):
    return db.execute(
        """
        SELECT j.employer_id FROM applications a JOIN job_read_model j USING (job_id)
        WHERE a.id = %s FOR UPDATE OF a FOR SHARE OF j
    """,
        (application_id,),
    ).fetchone()


def update_status(db, application_id: UUID, status: Status):
    return db.execute(
        """
        UPDATE applications SET status = %s,
            updated_at = CASE WHEN status <> %s THEN clock_timestamp() ELSE updated_at END
        WHERE id = %s RETURNING *
    """,
        (status, status, application_id),
    ).fetchone()


def begin_list(db):
    db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")


def _page(db, paging, scope, query, value):
    total = db.execute(
        "SELECT count(*) AS total FROM applications WHERE " + scope, (value,)
    ).fetchone()["total"]
    offset = (paging.page - 1) * paging.page_size
    rows = []
    if offset < total:
        rows = db.execute(
            query + " ORDER BY a.created_at DESC, a.id DESC LIMIT %s OFFSET %s",
            (value, min(total, paging.page_size), offset),
        ).fetchall()
    return {**paging.model_dump(), "total": total, "items": rows}


def tracked(db, candidate_id: UUID, paging: Pagination):
    return _page(
        db,
        paging,
        "candidate_id = %s",
        """
        SELECT a.*, j.title AS job_title FROM applications a JOIN job_read_model j USING (job_id)
        WHERE a.candidate_id = %s""",
        candidate_id,
    )


def applicants(db, job_id: UUID, paging: Pagination):
    return _page(
        db,
        paging,
        "job_id = %s",
        """
        SELECT a.*, c.email AS candidate_email FROM applications a JOIN candidate_read_model c USING (candidate_id)
        WHERE a.job_id = %s""",
        job_id,
    )
