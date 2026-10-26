"""Control de gasto diario.

El coste de cada investigación es una estimación calculada por el orquestador
(tokens + búsquedas + lecturas). Se acumula por día y se rechaza la siguiente
investigación si se supera el presupuesto.

Es una protección de sentido común para una app personal: evita que un bucle del
cliente o una tarde de pruebas deje una factura inesperada. No es contabilidad
exacta; DeepSeek es la fuente de verdad.
"""

from __future__ import annotations

import json
import logging
import os
import threading
from datetime import date, timedelta
from pathlib import Path
from typing import Any

log = logging.getLogger("atalaya.spend")


class SpendTracker:
    def __init__(self, path: Path | None, daily_limit_usd: float) -> None:
        self.path = path
        self.daily_limit_usd = max(0.0, float(daily_limit_usd))
        self._lock = threading.Lock()
        self._days: dict[str, float] = {}
        self._load()

    # ------------------------------------------------------------------ IO
    def _load(self) -> None:
        if not self.path or not self.path.exists():
            return
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                self._days = {
                    str(day): float(value)
                    for day, value in raw.items()
                    if isinstance(value, (int, float))
                }
        except Exception as exc:  # archivo corrupto no debe tumbar la app
            log.warning("no pude cargar el gasto: %s", exc)

    def _save(self) -> None:
        if not self.path:
            return
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(
                json.dumps(self._days, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            os.replace(tmp, self.path)
        except Exception as exc:
            log.warning("no pude guardar el gasto: %s", exc)

    # ----------------------------------------------------------------- API
    @staticmethod
    def _today() -> str:
        return date.today().isoformat()

    def spent_today(self) -> float:
        with self._lock:
            return round(self._days.get(self._today(), 0.0), 6)

    def remaining(self) -> float | None:
        if self.daily_limit_usd <= 0:
            return None
        return round(max(0.0, self.daily_limit_usd - self.spent_today()), 6)

    def can_spend(self) -> bool:
        if self.daily_limit_usd <= 0:
            return True
        return self.spent_today() < self.daily_limit_usd

    def record(self, usd: float) -> None:
        amount = max(0.0, float(usd))
        if amount <= 0:
            return
        with self._lock:
            day = self._today()
            self._days[day] = round(self._days.get(day, 0.0) + amount, 6)
            self._prune()
            self._save()

    def _prune(self) -> None:
        cutoff = (date.today() - timedelta(days=90)).isoformat()
        for day in [d for d in self._days if d < cutoff]:
            self._days.pop(day, None)

    def stats(self) -> dict[str, Any]:
        with self._lock:
            days = dict(sorted(self._days.items()))
        return {
            "daily_limit_usd": self.daily_limit_usd,
            "spent_today_usd": self.spent_today(),
            "remaining_today_usd": self.remaining(),
            "budget_enabled": self.daily_limit_usd > 0,
            "last_days": days,
        }
