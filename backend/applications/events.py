from datetime import datetime

import psycopg
from psycopg.types.json import Jsonb

from shared.candidate_events import CandidateRegistered
from shared.event_worker import CANDIDATE_QUEUE, JOB_CHECKPOINT, QUEUE
from shared.job_events import JobEvent


def apply_event(db, event: JobEvent):
    job = event.job
    db.execute(
        """
        INSERT INTO job_read_model (job_id, employer_id, status, title, revision, snapshot)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (job_id) DO UPDATE SET
            employer_id = EXCLUDED.employer_id, status = EXCLUDED.status,
            title = EXCLUDED.title, revision = EXCLUDED.revision, snapshot = EXCLUDED.snapshot
        WHERE job_read_model.revision < EXCLUDED.revision
    """,
        (
            job.id,
            job.employer_id,
            job.status,
            job.title,
            event.revision,
            Jsonb(job.model_dump(mode="json")),
        ),
    )


def consume_events(channel, stop):
    channel.basic_qos(prefetch_count=1)
    with psycopg.connect(connect_timeout=2, autocommit=True) as db:
        for method, properties, body in channel.consume(
            QUEUE, inactivity_timeout=1, exclusive=True
        ):
            if stop.is_set():
                break
            if method is not None:
                with db.transaction():
                    if properties and properties.type == JOB_CHECKPOINT:
                        db.execute(
                            """
                            INSERT INTO job_feed_progress (through_time) VALUES (%s)
                            ON CONFLICT (singleton) DO UPDATE SET through_time =
                                greatest(job_feed_progress.through_time, EXCLUDED.through_time)
                        """,
                            (datetime.fromisoformat(body.decode()),),
                        )
                    else:
                        apply_event(db, JobEvent.model_validate_json(body))
                channel.basic_ack(method.delivery_tag)


def consume_candidates(channel, stop):
    channel.basic_qos(prefetch_count=1)
    with psycopg.connect(connect_timeout=2, autocommit=True) as db:
        for method, _, body in channel.consume(CANDIDATE_QUEUE, inactivity_timeout=1):
            if stop.is_set():
                break
            if method is not None:
                event = CandidateRegistered.model_validate_json(body)
                with db.transaction():
                    db.execute(
                        """
                        INSERT INTO candidate_read_model (candidate_id, email)
                        VALUES (%s, %s) ON CONFLICT (candidate_id) DO NOTHING
                    """,
                        (event.candidate_id, event.email),
                    )
                channel.basic_ack(method.delivery_tag)
