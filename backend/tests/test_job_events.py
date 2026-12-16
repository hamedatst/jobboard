from datetime import UTC, datetime
from threading import Event
from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pika
import psycopg
import pytest

from applications import events as consumer
from jobs import events as publisher
from shared.event_worker import QUEUE
from shared.job_events import Job, JobEvent


@pytest.fixture
def event():
    now = datetime.now(UTC)
    job = Job(
        id=uuid4(),
        employer_id=uuid4(),
        title="Lead designer",
        company_name="Team",
        location="Milan",
        description="Design software for the public sector.",
        work_mode="Remote",
        employment_type="Part-time",
        status="Published",
        created_at=now,
        updated_at=now,
    )
    return JobEvent(event_id=uuid4(), name="job.created", revision=1, job=job)


def test_publisher_confirms_and_deletes_only_after_publish(event):
    db, channel = MagicMock(), MagicMock()
    db.execute.return_value.fetchone.return_value = (4, event.model_dump(mode="json"))
    channel.basic_publish.side_effect = pika.exceptions.StreamLostError()
    with pytest.raises(pika.exceptions.StreamLostError):
        publisher.publish_pending(db, channel)
    assert len(db.execute.call_args_list) == 1
    channel.basic_publish.side_effect = None
    assert publisher.publish_pending(db, channel)
    args = channel.basic_publish.call_args.kwargs
    assert (
        args["mandatory"]
        and args["routing_key"] == QUEUE
        and args["properties"].delivery_mode == 2
    )
    assert JobEvent.model_validate_json(args["body"]) == event
    assert db.execute.call_args.args == (
        "DELETE FROM job_outbox WHERE sequence = %s",
        (4,),
    )


@pytest.mark.parametrize("db_failure", [True, False])
def test_consumer_acknowledges_after_commit(event, monkeypatch, db_failure):
    channel, db = MagicMock(), MagicMock()
    monkeypatch.setattr(consumer.psycopg, "connect", lambda **kwargs: db)
    db.__enter__.return_value = db
    channel.consume.return_value = [
        (Mock(delivery_tag=7), None, event.model_dump_json())
    ]
    transaction = db.transaction.return_value
    if db_failure:
        transaction.__exit__.side_effect = psycopg.OperationalError()
        with pytest.raises(psycopg.OperationalError):
            consumer.consume_events(channel, Event())
        channel.basic_ack.assert_not_called()
    else:
        consumer.consume_events(channel, Event())
        channel.basic_ack.assert_called_once_with(7)
    sql, values = db.execute.call_args.args
    assert "WHERE job_read_model.revision < EXCLUDED.revision" in sql
    assert values[:5] == (
        event.job.id,
        event.job.employer_id,
        event.job.status,
        event.job.title,
        event.revision,
    )


def test_publisher_enables_confirms_before_polling(monkeypatch):
    channel, db = MagicMock(), MagicMock()
    monkeypatch.setattr(publisher.psycopg, "connect", lambda **kwargs: db)
    stop = Event()

    def poll(connection, active_channel):
        active_channel.confirm_delivery.assert_called_once_with()
        stop.set()
        return True

    monkeypatch.setattr(publisher, "publish_pending", poll)
    publisher.publish_events(channel, stop)
