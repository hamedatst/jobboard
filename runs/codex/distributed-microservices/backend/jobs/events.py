import json

import pika
import psycopg

from shared.event_worker import JOB_CHECKPOINT, QUEUE


def publish_pending(db, channel) -> bool:
    with db.transaction():
        row = db.execute("""
            SELECT sequence, payload FROM job_outbox
            ORDER BY sequence LIMIT 1 FOR UPDATE SKIP LOCKED
        """).fetchone()
        if row is None:
            return False
        sequence, payload = row
        channel.basic_publish(
            exchange="",
            routing_key=QUEUE,
            mandatory=True,
            body=json.dumps(payload).encode(),
            properties=pika.BasicProperties(
                delivery_mode=2,
                content_type="application/json",
                message_id=payload["event_id"],
                type=payload["name"],
            ),
        )
        db.execute("DELETE FROM job_outbox WHERE sequence = %s", (sequence,))
        return True


def publish_checkpoint(db, channel):
    # The timestamp precedes the statement snapshot. Every job committed through
    # this instant has already been confirmed to this queue if the outbox is empty.
    row = db.execute(
        "SELECT statement_timestamp() WHERE NOT EXISTS (SELECT 1 FROM job_outbox)"
    ).fetchone()
    if row:
        channel.basic_publish(
            exchange="",
            routing_key=QUEUE,
            mandatory=True,
            properties=pika.BasicProperties(type=JOB_CHECKPOINT, expiration="5000"),
            body=row[0].isoformat().encode(),
        )


def publish_events(channel, stop):
    channel.confirm_delivery()
    with psycopg.connect(connect_timeout=2, autocommit=True) as db:
        # A single publisher orders checkpoints behind confirmed lifecycle events.
        while not db.execute("SELECT pg_try_advisory_lock(74032003)").fetchone()[0]:
            channel.connection.process_data_events(time_limit=0.5)
            if stop.is_set():
                return
        while not stop.is_set():
            if not publish_pending(db, channel):
                publish_checkpoint(db, channel)
                channel.connection.process_data_events(time_limit=0.25)
