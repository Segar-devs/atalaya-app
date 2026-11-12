"""Caché de investigaciones completas.

Repetir la misma pregunta en el mismo contexto debe ser instantáneo y gratis.
Se cachea el **resultado ya verificado**, nunca el borrador.

- Clave: pregunta normalizada + modo + idioma + filtros + hash del historial.
  Incluir el historial evita devolver una respuesta que ignoraba el contexto de
  una conversación anterior.
- TTL configurable (6 h por defecto) y límite de entradas con desalojo LRU.
- Solo se cachean respuestas entregadas; las abstenciones no (pueden ser
  transitorias por una caída de búsqueda).
"""

from __future__ import annotations

import copy
import hashlib
import json
import threading
import time
from dataclasses import dataclass, field
from typing import Any


@dataclass
class _Entry:
    payload: dict[str, Any]
    stored_at: float
    ttl: float
    hits: int = field(default=0)


class ResultCache:
    def __init__(self, ttl_seconds: int = 21_600, max_entries: int = 100) -> None:
        self.ttl_seconds = max(0, int(ttl_seconds))
        self.max_entries = max(1, int(max_entries))
        self._data: dict[str, _Entry] = {}
        self._lock = threading.Lock()
        self._hits = 0
        self._misses = 0

    @property
    def enabled(self) -> bool:
        return self.ttl_seconds > 0

    @staticmethod
    def make_key(*parts: Any) -> str:
        raw = json.dumps(parts, ensure_ascii=False, sort_keys=True, default=str)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get(self, key: str) -> tuple[dict[str, Any], int] | None:
        """Devuelve (payload, edad_en_segundos) o None."""
        if not self.enabled:
            return None
        now = time.monotonic()
        with self._lock:
            entry = self._data.get(key)
            if entry is None:
                self._misses += 1
                return None
            age = now - entry.stored_at
            if age > entry.ttl:
                self._data.pop(key, None)
                self._misses += 1
                return None
            entry.hits += 1
            self._hits += 1
            # LRU: mover al final
            self._data.pop(key)
            self._data[key] = entry
            return copy.deepcopy(entry.payload), int(age)

    def set(self, key: str, payload: dict[str, Any], ttl_seconds: float | None = None) -> None:
        if not self.enabled:
            return
        ttl = max(0, float(ttl_seconds)) if ttl_seconds is not None else self.ttl_seconds
        with self._lock:
            self._data.pop(key, None)
            self._data[key] = _Entry(
                payload=copy.deepcopy(payload), stored_at=time.monotonic(), ttl=ttl
            )
            while len(self._data) > self.max_entries:
                oldest = next(iter(self._data))
                self._data.pop(oldest, None)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()

    def stats(self) -> dict[str, Any]:
        with self._lock:
            total = self._hits + self._misses
            return {
                "enabled": self.enabled,
                "ttl_seconds": self.ttl_seconds,
                "entries": len(self._data),
                "hits": self._hits,
                "misses": self._misses,
                "hit_rate": round(self._hits / total, 3) if total else 0.0,
            }
