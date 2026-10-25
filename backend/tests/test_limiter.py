from __future__ import annotations

import asyncio

import pytest

from app.errors import AppError, ErrorCode
from app.limiter import RateLimiter


async def test_concurrency_is_enforced() -> None:
    limiter = RateLimiter(concurrency=1, per_minute=10)
    await limiter.acquire()
    assert limiter.active == 1

    with pytest.raises(AppError) as info:
        await limiter.acquire(wait_seconds=0.05)
    assert info.value.code == ErrorCode.RATE_LIMITED
    assert info.value.status == 429

    limiter.release()
    assert limiter.active == 0


async def test_per_minute_window_is_enforced() -> None:
    limiter = RateLimiter(concurrency=5, per_minute=2)
    await limiter.acquire()
    await limiter.acquire()
    limiter.release()
    limiter.release()

    with pytest.raises(AppError) as info:
        await limiter.acquire()
    assert info.value.code == ErrorCode.RATE_LIMITED
    assert info.value.retryable is True


async def test_slot_releases_on_error() -> None:
    limiter = RateLimiter(concurrency=1, per_minute=10)
    with pytest.raises(RuntimeError):
        async with limiter.slot():
            raise RuntimeError("boom")
    assert limiter.active == 0

    async with limiter.slot():
        assert limiter.active == 1
    assert limiter.active == 0


async def test_waiting_acquire_succeeds_when_slot_frees() -> None:
    limiter = RateLimiter(concurrency=1, per_minute=10)
    await limiter.acquire()

    async def release_soon() -> None:
        await asyncio.sleep(0.05)
        limiter.release()

    releaser = asyncio.create_task(release_soon())
    await limiter.acquire(wait_seconds=1.0)
    assert limiter.active == 1
    await releaser
    limiter.release()
