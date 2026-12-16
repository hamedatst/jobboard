import asyncio
import logging
import os
from collections.abc import Callable
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event, Thread

import pika
import psycopg

QUEUE = "applications.job-lifecycle.v1"
CANDIDATE_QUEUE = "applications.candidates.v1"
JOB_CHECKPOINT = "jobs.checkpoint"
logger = logging.getLogger(__name__)


def run_worker(queue: str, work: Callable, stop: Event) -> None:
    while not stop.is_set():
        try:
            settings = pika.ConnectionParameters(
                host=os.environ["AMQP_HOST"],
                credentials=pika.PlainCredentials(
                    os.environ["AMQP_USER"], os.environ["AMQP_PASSWORD"]
                ),
                socket_timeout=3,
                stack_timeout=6,
                blocked_connection_timeout=10,
                heartbeat=20,
            )
            with pika.BlockingConnection(settings) as broker:
                channel = broker.channel()
                channel.queue_declare(
                    queue=queue, durable=True, arguments={"x-queue-type": "classic"}
                )
                work(channel, stop)
        except (pika.exceptions.AMQPError, psycopg.Error, OSError, ValueError) as exc:
            logger.warning(
                "Worker for %s will reconnect (%s)", queue, type(exc).__name__
            )
            stop.wait(2)


@asynccontextmanager
async def event_workers(*workers: tuple[str, Callable]):
    stop = Event()
    threads = [
        Thread(target=run_worker, args=(queue, work, stop), daemon=True)
        for queue, work in workers
    ]
    for thread in threads:
        thread.start()
    try:
        yield
    finally:
        stop.set()
        await asyncio.gather(*(asyncio.to_thread(thread.join, 8) for thread in threads))


def worker_lifespan(
    schema: Path, work: Callable, *additional_workers: tuple[str, Callable]
):
    def initialize():
        with psycopg.connect(connect_timeout=2) as db:
            db.execute("SELECT pg_advisory_xact_lock(74032002)")
            db.execute(schema.read_text())

    @asynccontextmanager
    async def lifespan(app):
        while True:
            try:
                await asyncio.to_thread(initialize)
                break
            except psycopg.OperationalError:
                logger.warning("Waiting for service database")
                await asyncio.sleep(2)

        async with event_workers((QUEUE, work), *additional_workers):
            yield

    return lifespan
