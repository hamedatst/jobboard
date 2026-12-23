import asyncio

from app.events.progress import DeliveryTracker


async def hold(tracker: DeliveryTracker, entered: asyncio.Event, release: asyncio.Event) -> None:
    async with tracker.track():
        entered.set()
        await release.wait()


async def test_catch_up_returns_at_once_when_nothing_is_in_progress() -> None:
    tracker = DeliveryTracker(timeout=5)

    async with asyncio.timeout(1):
        assert await tracker.catch_up() is True


async def test_catch_up_waits_for_deliveries_received_before_it() -> None:
    tracker = DeliveryTracker(timeout=5)
    entered, release = asyncio.Event(), asyncio.Event()
    delivery = asyncio.create_task(hold(tracker, entered, release))
    await entered.wait()

    waiter = asyncio.create_task(tracker.catch_up())
    await asyncio.sleep(0.02)
    assert not waiter.done()

    release.set()
    assert await waiter is True
    await delivery


async def test_catch_up_ignores_deliveries_received_after_it() -> None:
    tracker = DeliveryTracker(timeout=5)
    first_entered, first_release = asyncio.Event(), asyncio.Event()
    later_entered, later_release = asyncio.Event(), asyncio.Event()
    first = asyncio.create_task(hold(tracker, first_entered, first_release))
    await first_entered.wait()

    waiter = asyncio.create_task(tracker.catch_up())
    await asyncio.sleep(0)
    later = asyncio.create_task(hold(tracker, later_entered, later_release))
    await later_entered.wait()

    first_release.set()
    async with asyncio.timeout(1):
        assert await waiter is True  # the later delivery is still in progress
    later_release.set()
    await asyncio.gather(first, later)


async def test_catch_up_gives_up_after_the_timeout() -> None:
    tracker = DeliveryTracker(timeout=0.05)
    entered, release = asyncio.Event(), asyncio.Event()
    delivery = asyncio.create_task(hold(tracker, entered, release))
    await entered.wait()

    assert await tracker.catch_up() is False

    release.set()
    await delivery


async def test_a_failed_delivery_still_counts_as_handled() -> None:
    tracker = DeliveryTracker(timeout=5)

    async def failing() -> None:
        async with tracker.track():
            raise RuntimeError("processing failed")

    task = asyncio.create_task(failing())
    await asyncio.gather(task, return_exceptions=True)

    async with asyncio.timeout(1):
        assert await tracker.catch_up() is True
