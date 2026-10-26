"""Almacén temporal del texto extraído de las fuentes.

Permite que la app muestre la fuente completa dentro de la aplicación sin salir
al navegador. El contenido es el Markdown que devolvió la Fetch API (o el resumen
si no se llegó a leer la página).

Vive en memoria con TTL: es una caché de lectura, no un archivo histórico. Si el
contenido ya no está, la app debe abrir la URL original.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from typing import Any


@dataclass
class _Doc:
    title: str
    url: str
    content: str
    stored_at: float


class ContentStore:
    def __init__(self, ttl_seconds: int = 86_400, max_entries: int = 200) -> None:
        self.ttl_seconds = max(0, int(ttl_seconds))
        self.max_entries = max(1, int(max_entries))
        self._docs: dict[str, _Doc] = {}
        self._lock = threading.Lock()
        self._hits = 0
        self._misses = 0

    def put(self, source_id: str, title: str, url: str, content: str) -> None:
        if not self.ttl_seconds or not source_id or not content.strip():
            return
        with self._lock:
            self._docs.pop(source_id, None)
            self._docs[source_id] = _Doc(
                title=title, url=url, content=content[:40_000], stored_at=time.monotonic()
            )
            while len(self._docs) > self.max_entries:
                self._docs.pop(next(iter(self._docs)), None)

    def get(self, source_id: str) -> dict[str, Any] | None:
        if not self.ttl_seconds:
            return None
        now = time.monotonic()
        with self._lock:
            doc = self._docs.get(source_id)
            if doc is None:
                self._misses += 1
                return None
            if now - doc.stored_at > self.ttl_seconds:
                self._docs.pop(source_id, None)
                self._misses += 1
                return None
            self._hits += 1
            return {
                "id": source_id,
                "title": doc.title,
                "url": doc.url,
                "content": doc.content,
                "age_seconds": int(now - doc.stored_at),
            }

    def stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                "entries": len(self._docs),
                "ttl_seconds": self.ttl_seconds,
                "hits": self._hits,
                "misses": self._misses,
            }
