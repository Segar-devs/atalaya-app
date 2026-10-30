"""Modelos del informe exportable.

Es un contrato independiente del pipeline: la app puede exportar el resultado
que acaba de recibir o uno guardado en su biblioteca, sin depender del hilo.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

from ..contracts import Mode


class ExportSource(BaseModel):
    n: int = Field(ge=1, le=99)
    title: str = Field(min_length=1, max_length=300)
    url: str
    domain: str = Field(default="", max_length=120)

    @field_validator("url")
    @classmethod
    def _http_only(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError(f"url no exportable: {value!r}")
        return value


class ExportRequest(BaseModel):
    format: Literal["docx"] = "docx"
    title: str = Field(min_length=3, max_length=300)
    question: str = Field(min_length=3, max_length=500)
    markdown: str = Field(min_length=1, max_length=100_000)
    sources: list[ExportSource] = Field(default_factory=list, max_length=30)
    confidence: Literal["alta", "media", "baja"] = "media"
    limitations: list[str] = Field(default_factory=list, max_length=10)
    mode: Mode = "deep"
    language: Literal["es", "en"] = "es"
    created_at: datetime | None = None
