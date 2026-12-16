import json

import pika
import psycopg

from shared.event_worker import QUEUE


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


def publish_events(channel, stop):
    channel.confirm_delivery()
    with psycopg.connect(connect_timeout=2, autocommit=True) as db:
        while not stop.is_set():
            if not publish_pending(db, channel):
                channel.connection.process_data_events(time_limit=0.5)
