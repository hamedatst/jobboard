import psycopg
from psycopg.types.json import Jsonb

from shared.event_worker import QUEUE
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
        for method, properties, body in channel.consume(QUEUE, inactivity_timeout=1):
            if stop.is_set():
                break
            if method is not None:
                with db.transaction():
                    apply_event(db, JobEvent.model_validate_json(body))
                channel.basic_ack(method.delivery_tag)
