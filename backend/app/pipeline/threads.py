"""Hilos de conversación: solo se guarda lo que ya pasó verificación (I6)."""

from __future__ import annotations

import json
import logging
import os
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, Field

from ..contracts import Citation, Mode

log = logging.getLogger("atalaya.threads")


class Turn(BaseModel):
    question: str
    answer: str
    citations: list[Citation] = Field(default_factory=list)
    mode: Mode
    confidence: str = "media"
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class Thread(BaseModel):
    id: str
    turns: list[Turn] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class ThreadStore:
    """Persistencia simple en JSON. Suficiente para uso personal y sin servidor."""

    def __init__(self, path: Path | None = None, max_threads: int = 200) -> None:
        self.path = path
        self.max_threads = max_threads
        self._threads: dict[str, Thread] = {}
        self._mutex = threading.RLock()
        self._load()

    # ------------------------------------------------------------------ IO
    def _load(self) -> None:
        if not self.path or not self.path.exists():
            return
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            for item in raw:
                thread = Thread.model_validate(item)
                self._threads[thread.id] = thread
            log.info("hilos cargados: %s", len(self._threads))
        except Exception as exc:  # archivo corrupto no debe tumbar la app
            log.warning("no pude cargar hilos: %s", exc)

    def _save(self) -> None:
        if not self.path:
            return
        with self._mutex:
            try:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                ordered = sorted(
                    self._threads.values(), key=lambda t: t.updated_at, reverse=True
                )[: self.max_threads]
                payload = [t.model_dump(mode="json") for t in ordered]
                tmp = self.path.with_suffix(".tmp")
                tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
                os.replace(tmp, self.path)
            except Exception as exc:
                log.warning("no pude guardar hilos: %s", exc)

    # --------------------------------------------------------------- API
    def new_id(self) -> str:
        return uuid.uuid4().hex[:16]

    def get(self, thread_id: str | None) -> Thread | None:
        if not thread_id:
            return None
        return self._threads.get(thread_id)

    def ensure(self, thread_id: str | None) -> Thread:
        with self._mutex:
            thread = self.get(thread_id)
            if thread:
                return thread
            thread = Thread(id=thread_id or self.new_id())
            self._threads[thread.id] = thread
            self._prune()
            return thread

    def append(
        self,
        thread_id: str | None,
        *,
        question: str,
        answer: str,
        citations: list[Citation],
        mode: Mode,
        confidence: str,
    ) -> Thread:
        thread = self.ensure(thread_id)
        with self._mutex:
            thread.turns.append(
                Turn(
                    question=question,
                    answer=answer,
                    citations=citations,
                    mode=mode,
                    confidence=confidence,
                )
            )
            thread.updated_at = datetime.now(UTC)
            self._prune()
            self._save()
        return thread

    def context(self, thread_id: str | None, limit: int = 2) -> str:
        """Contexto compacto para planificador y redactor (no todo el hilo)."""
        thread = self.get(thread_id)
        if not thread or not thread.turns:
            return ""
        lines: list[str] = []
        for turn in thread.turns[-limit:]:
            lines.append(f"Usuario: {turn.question}")
            preview = " ".join(turn.answer.split())[:500]
            lines.append(f"Atalaya: {preview}")
        return "\n".join(lines)

    def list_recent(self, limit: int = 30) -> list[Thread]:
        with self._mutex:
            ordered = sorted(
                self._threads.values(), key=lambda t: t.updated_at, reverse=True
            )
            return ordered[:limit]

    def delete(self, thread_id: str) -> bool:
        with self._mutex:
            existed = self._threads.pop(thread_id, None) is not None
            if existed:
                self._save()
            return existed

    def _prune(self) -> None:
        if len(self._threads) <= self.max_threads:
            return
        ordered = sorted(self._threads.values(), key=lambda t: t.updated_at, reverse=True)
        for thread in ordered[self.max_threads :]:
            self._threads.pop(thread.id, None)
