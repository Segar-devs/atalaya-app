"""Exportación de investigaciones a archivos."""

from __future__ import annotations

import re
import unicodedata
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from ..errors import AppError
from ..exporters import ExportRequest, build_docx_report
from .security import require_token

router = APIRouter(prefix="/api", dependencies=[Depends(require_token)])

DOCX_MIME = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)


class ExportResult(BaseModel):
    filename: str
    bytes: int
    format: str


def _slug(value: str, limit: int = 60) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_only = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_only).strip("-").lower()
    return (slug or "informe")[:limit].strip("-")


@router.post("/export")
async def export_report(payload: ExportRequest) -> Response:
    """Genera el informe en el formato pedido y lo devuelve como archivo."""
    if payload.format != "docx":
        raise AppError(
            "invalid_request",
            "formato no soportado en el servidor; el PDF se genera en la app",
            status=422,
        )

    try:
        content = build_docx_report(payload)
    except Exception as exc:
        raise AppError(
            "pipeline_error", "no se pudo generar el documento", status=500
        ) from exc

    stamp = (payload.created_at or datetime.now(UTC)).astimezone(UTC).strftime(
        "%Y%m%d"
    )
    filename = f"atalaya-{_slug(payload.title)}-{stamp}.docx"
    return Response(
        content=content,
        media_type=DOCX_MIME,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Length": str(len(content)),
            "Cache-Control": "no-store",
        },
    )
