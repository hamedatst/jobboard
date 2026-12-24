from datetime import UTC, datetime
from threading import Event
from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pika
import psycopg
import pytest

from applications import events as consumer
from identity import events as identity
from jobs import events as jobs
from shared.event_worker import CANDIDATE_QUEUE, JOB_CHECKPOINT, QUEUE, run_worker


@pytest.mark.parametrize(
    "failure", [pika.exceptions.StreamLostError, psycopg.OperationalError]
)
def test_worker_reconnects_and_redeclares_queue_after_outage(monkeypatch, failure):
    stop = Event()
    monkeypatch.setattr(stop, "wait", Mock())
    for key in ("AMQP_HOST", "AMQP_USER", "AMQP_PASSWORD"):
        monkeypatch.setenv(key, "test")
    connections = [MagicMock(), MagicMock()]
    monkeypatch.setattr(pika, "BlockingConnection", Mock(side_effect=connections))

    def work(channel, stop_event):
        if channel is connections[0].__enter__.return_value.channel.return_value:
            raise failure()
        stop_event.set()

    run_worker(QUEUE, work, stop)
    stop.wait.assert_called_once()
    for connection in connections:
        channel = connection.__enter__.return_value.channel.return_value
        channel.queue_declare.assert_called_once_with(
            queue=QUEUE, durable=True, arguments={"x-queue-type": "classic"}
        )


def test_candidate_publication_survives_failure_and_can_be_replayed(monkeypatch):
    db, channel = MagicMock(), MagicMock()
    uid = uuid4()
    db.execute.return_value.fetchone.return_value = (uid, "person@example.test")
    channel.basic_publish.side_effect = pika.exceptions.StreamLostError()
    with pytest.raises(pika.exceptions.StreamLostError):
        identity.announce_next(db, channel)
    assert db.execute.call_count == 1
    channel.basic_publish.side_effect = None
    assert identity.announce_next(db, channel)
    assert db.execute.call_args.args[1] == (uid,)
    sent = channel.basic_publish.call_args.kwargs
    assert (
        sent["routing_key"] == CANDIDATE_QUEUE and sent["properties"].delivery_mode == 2
    )

    target = MagicMock()
    target.__enter__.return_value = target
    monkeypatch.setattr(consumer.psycopg, "connect", lambda **kwargs: target)
    channel.consume.return_value = [
        (Mock(delivery_tag=n), None, sent["body"]) for n in (1, 2)
    ]
    consumer.consume_candidates(channel, Event())
    assert channel.basic_ack.call_count == 2
    for call in target.execute.call_args_list:
        assert "ON CONFLICT (candidate_id) DO NOTHING" in call.args[0]
        assert call.args[1] == (uid, "person@example.test")


def test_checkpoint_only_when_outbox_empty():
    db, channel = MagicMock(), MagicMock()
    now = datetime.now(UTC)
    db.execute.return_value.fetchone.side_effect = [None, (now,)]
    jobs.publish_checkpoint(db, channel)
    channel.basic_publish.assert_not_called()
    jobs.publish_checkpoint(db, channel)
    assert "NOT EXISTS (SELECT 1 FROM job_outbox)" in db.execute.call_args.args[0]
    sent = channel.basic_publish.call_args.kwargs
    assert sent["routing_key"] == QUEUE and sent["properties"].type == JOB_CHECKPOINT
    assert sent["body"].decode() == now.isoformat()


def test_checkpoint_commit_precedes_ack(monkeypatch):
    channel, db = MagicMock(), MagicMock()
    db.__enter__.return_value = db
    monkeypatch.setattr(consumer.psycopg, "connect", lambda **kwargs: db)
    now = datetime.now(UTC)
    channel.consume.return_value = [
        (Mock(delivery_tag=1), Mock(type=JOB_CHECKPOINT), now.isoformat().encode())
    ]
    db.transaction.return_value.__exit__.side_effect = psycopg.OperationalError()
    with pytest.raises(psycopg.OperationalError):
        consumer.consume_events(channel, Event())
    channel.basic_ack.assert_not_called()
    assert db.execute.call_args.args[1] == (now,)
    assert channel.consume.call_args.kwargs["exclusive"]
