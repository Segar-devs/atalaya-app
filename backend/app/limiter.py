"""Control de concurrencia y frecuencia.

Protege dos cosas distintas:

- **Concurrencia**: cuántas investigaciones corren a la vez (cada una lanza
  varias búsquedas y llamadas al modelo).
- **Frecuencia**: cuántas se aceptan por minuto, para que un bucle del cliente
  no vacíe el saldo de DeepSeek.

Es un limitador en proceso. Si algún día se ejecuta con varios workers, hay que
moverlo a Redis o a un proxy; el README lo advierte.
"""

from __future__ import annotations

import asyncio
import time
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from .errors import AppError, ErrorCode


class RateLimiter:
    def __init__(self, concurrency: int = 2, per_minute: int = 8) -> None:
        self.concurrency = max(1, concurrency)
        self.per_minute = max(1, per_minute)
        self._slots = asyncio.Semaphore(self.concurrency)
        self._hits: deque[float] = deque()
        self._lock = asyncio.Lock()
        self._active = 0

    @property
    def active(self) -> int:
        return self._active

    async def acquire(self, wait_seconds: float = 20.0) -> None:
        async with self._lock:
            now = time.monotonic()
            while self._hits and now - self._hits[0] >= 60:
                self._hits.popleft()
            if len(self._hits) >= self.per_minute:
                retry_after = int(60 - (now - self._hits[0])) + 1
                raise AppError(
                    ErrorCode.RATE_LIMITED,
                    f"demasiadas investigaciones seguidas; espera {retry_after} segundos",
                    status=429,
                    retryable=True,
                )
            self._hits.append(now)

        try:
            await asyncio.wait_for(self._slots.acquire(), timeout=wait_seconds)
        except TimeoutError as exc:
            raise AppError(
                ErrorCode.RATE_LIMITED,
                "ya hay investigaciones en curso; intenta de nuevo en unos segundos",
                status=429,
                retryable=True,
            ) from exc
        self._active += 1

    def release(self) -> None:
        self._active = max(0, self._active - 1)
        self._slots.release()

    @asynccontextmanager
    async def slot(self) -> AsyncIterator[None]:
        await self.acquire()
        try:
            yield
        finally:
            self.release()
