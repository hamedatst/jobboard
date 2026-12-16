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
logger = logging.getLogger(__name__)


def run_worker(work: Callable, stop: Event) -> None:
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
                    queue=QUEUE, durable=True, arguments={"x-queue-type": "classic"}
                )
                work(channel, stop)
        except (pika.exceptions.AMQPError, psycopg.Error, OSError, ValueError) as exc:
            logger.warning("Job event worker will reconnect (%s)", type(exc).__name__)
            stop.wait(2)


def worker_lifespan(schema: Path, work: Callable):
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

        stop = Event()
        worker = Thread(target=run_worker, args=(work, stop), daemon=True)
        worker.start()
        try:
            yield
        finally:
            stop.set()
            await asyncio.to_thread(worker.join, 8)

    return lifespan
