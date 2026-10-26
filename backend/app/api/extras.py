"""Feedback, lector de fuentes y estadísticas de uso."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from ..contracts import Mode
from ..errors import AppError
from .security import require_token

router = APIRouter(prefix="/api", dependencies=[Depends(require_token)])


class FeedbackIn(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    rating: Literal["up", "down"]
    thread_id: str | None = Field(default=None, max_length=64)
    mode: Mode | None = None
    confidence: Literal["alta", "media", "baja"] | None = None
    comment: str = Field(default="", max_length=500)


@router.post("/feedback")
async def send_feedback(payload: FeedbackIn, request: Request) -> dict:
    record = request.app.state.feedback.add(payload.model_dump(exclude_none=True))
    return {"ok": True, "id": record["id"]}


@router.get("/feedback/summary")
async def feedback_summary(request: Request, days: int = 30) -> dict:
    return request.app.state.feedback.summary(days=days)


@router.get("/sources/{source_id}")
async def source_content(source_id: str, request: Request) -> dict:
    doc = request.app.state.content.get(source_id)
    if doc is None:
        raise AppError(
            "source_unavailable",
            "el texto de esa fuente ya no está en memoria; abre la URL original",
            status=404,
        )
    return doc


@router.get("/stats")
async def stats(request: Request) -> dict:
    return {
        "spend": request.app.state.spend.stats(),
        "cache": request.app.state.orchestrator.cache.stats(),
        "content": request.app.state.content.stats(),
        "feedback": request.app.state.feedback.summary(days=7),
        "threads": len(request.app.state.threads.list_recent(1000)),
    }
