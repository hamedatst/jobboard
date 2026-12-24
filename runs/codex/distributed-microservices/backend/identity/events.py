import pika
import psycopg

from shared.candidate_events import CandidateRegistered
from shared.event_worker import CANDIDATE_QUEUE


def announce_next(db, channel):
    with db.transaction():
        row = db.execute("""
            SELECT a.candidate_id, u.email FROM candidate_announcements a
            JOIN users u ON u.id = a.candidate_id WHERE NOT a.published
            LIMIT 1 FOR UPDATE OF a SKIP LOCKED
        """).fetchone()
        if row is None:
            return False
        candidate_id, email = row
        event = CandidateRegistered(
            name="candidate.registered", candidate_id=candidate_id, email=email
        )
        channel.basic_publish(
            exchange="",
            routing_key=CANDIDATE_QUEUE,
            mandatory=True,
            properties=pika.BasicProperties(
                delivery_mode=2,
                type=event.name,
                content_type="application/json",
                message_id=str(candidate_id),
            ),
            body=event.model_dump_json().encode(),
        )
        db.execute(
            "UPDATE candidate_announcements SET published = true WHERE candidate_id = %s",
            (candidate_id,),
        )
        return True


def publish_candidates(channel, stop):
    channel.confirm_delivery()
    with psycopg.connect(connect_timeout=2, autocommit=True) as db:
        while not stop.is_set():
            if not announce_next(db, channel):
                channel.connection.process_data_events(time_limit=0.25)
