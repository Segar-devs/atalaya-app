"""Feedback del usuario sobre las respuestas.

Es la señal que falta para mejorar el verificador: un 👍/👎 sobre la respuesta
completa vale más que cualquier ajuste a ojo. Se guarda como JSONL (fácil de
leer y de procesar en las evals).

No se guarda la respuesta entera, solo la pregunta, el modo, la valoración y la
confianza que dio el sistema.
"""

from __future__ import annotations

import json
import logging
import threading
import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

log = logging.getLogger("atalaya.feedback")


class FeedbackStore:
    def __init__(self, path: Path | None) -> None:
        self.path = path
        self._lock = threading.Lock()
        self._records: list[dict[str, Any]] = []
        self._load()

    def _load(self) -> None:
        if not self.path or not self.path.exists():
            return
        try:
            for line in self.path.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if isinstance(record, dict):
                    self._records.append(record)
        except Exception as exc:
            log.warning("no pude cargar el feedback: %s", exc)

    def add(self, record: dict[str, Any]) -> dict[str, Any]:
        payload = {
            "id": uuid.uuid4().hex[:12],
            "created_at": datetime.now(UTC).isoformat(),
            **record,
        }
        with self._lock:
            self._records.append(payload)
            if self.path:
                try:
                    self.path.parent.mkdir(parents=True, exist_ok=True)
                    with self.path.open("a", encoding="utf-8") as handle:
                        handle.write(json.dumps(payload, ensure_ascii=False) + "\n")
                except Exception as exc:
                    log.warning("no pude guardar el feedback: %s", exc)
        return payload

    def summary(self, days: int = 30) -> dict[str, Any]:
        cutoff = datetime.now(UTC) - timedelta(days=max(1, min(365, days)))
        recent: list[dict[str, Any]] = []
        for record in self._records:
            try:
                created = datetime.fromisoformat(str(record.get("created_at")))
            except ValueError:
                continue
            if created.tzinfo is None:
                created = created.replace(tzinfo=UTC)
            if created >= cutoff:
                recent.append(record)

        ratings = Counter(str(r.get("rating", "")) for r in recent)
        by_mode = Counter(str(r.get("mode", "")) for r in recent)
        negatives = [
            {
                "question": r.get("question", ""),
                "mode": r.get("mode", ""),
                "confidence": r.get("confidence", ""),
                "comment": r.get("comment", ""),
                "created_at": r.get("created_at", ""),
            }
            for r in recent
            if r.get("rating") == "down"
        ][-10:]
        total = len(recent)
        up = ratings.get("up", 0)
        return {
            "days": days,
            "total": total,
            "up": up,
            "down": ratings.get("down", 0),
            "positive_rate": round(up / total, 3) if total else 0.0,
            "by_mode": dict(by_mode),
            "recent_negative": negatives,
        }
