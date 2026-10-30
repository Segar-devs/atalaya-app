"""Contratos del pipeline de Atalaya.

Diseño por contrato aplicado a un pipeline de investigación. Cada etapa recibe
un modelo validado y devuelve otro. Si una etapa rompe su contrato, el pipeline
falla *antes* de mostrarle al usuario algo potencialmente inventado.

Los seis contratos son:

1. ResearchRequest  -> entrada (precondiciones de la investigación)
2. ResearchPlan     -> plan (queries acotadas, sin duplicados)
3. SourceSet        -> evidencia (URLs únicas, fuentes citables)
4. ResearchAnswer   -> respuesta (toda cita resuelve a una fuente entregada)
5. AuditResult      -> verificación (pass / repair / abstain)
6. ResearchResult   -> entrega (lo que recibe el cliente, ya verificado)

Invariantes globales (se hacen cumplir en el orquestador):

- I1  No hay respuesta sin evidencia: si hay menos fuentes que el mínimo del
      modo, se responde con una abstención, no con el borrador.
- I2  Ninguna cita [n] puede apuntar a una fuente que no se entregue.
- I3  Las fuentes se entregan únicas por URL, con diversidad de dominio.
- I4  Si el auditor dicta "abstain", el borrador se descarta.
- I5  Toda respuesta lleva confianza y limitaciones explícitas.
- I6  En el hilo solo se guardan respuestas ya verificadas.
"""

from __future__ import annotations

import hashlib
import re
from datetime import UTC, datetime
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator, model_validator

Mode = Literal["quick", "deep", "academic", "news"]
Stage = Literal[
    "planning",
    "searching",
    "reading",
    "writing",
    "verifying",
    "repairing",
    "abstaining",
    "done",
]
Confidence = Literal["alta", "media", "baja"]
Verdict = Literal["pass", "repair", "abstain"]
Severity = Literal["ok", "weak", "unsupported"]

CITATION_RE = re.compile(r"\[(\d{1,2})\]")
MAX_QUERY_CHARS = 128  # límite duro de la Search API de DeepSeek


# --------------------------------------------------------------------------
# 1. Entrada
# --------------------------------------------------------------------------
class ResearchRequest(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    mode: Mode = "deep"
    thread_id: str | None = Field(default=None, max_length=64)
    language: Literal["es", "en"] = "es"
    domains_allow: list[str] = Field(default_factory=list, max_length=20)
    domains_deny: list[str] = Field(default_factory=list, max_length=20)
    after: str | None = Field(default=None, pattern=r"^\d{4}(-\d{2}(-\d{2})?)?$")

    @field_validator("question")
    @classmethod
    def _squash(cls, value: str) -> str:
        return " ".join(value.split())

    @model_validator(mode="after")
    def _no_allow_and_deny(self) -> ResearchRequest:
        if self.domains_allow and self.domains_deny:
            raise ValueError("no se puede usar allowlist y denylist a la vez")
        return self


# --------------------------------------------------------------------------
# 2. Plan
# --------------------------------------------------------------------------
class SearchQuery(BaseModel):
    q: str = Field(min_length=2)
    kind: Literal["primary", "secondary", "verification"] = "primary"
    rationale: str = Field(default="", max_length=180)

    @field_validator("q")
    @classmethod
    def _single_line(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("query vacía")
        return value[:MAX_QUERY_CHARS]


class ResearchPlan(BaseModel):
    intent: str = Field(min_length=3, max_length=300)
    language: str = Field(default="es", pattern=r"^[a-z]{2}$")
    queries: list[SearchQuery] = Field(min_length=1, max_length=5)
    caveats: list[str] = Field(default_factory=list, max_length=3)
    simplified: bool = False

    @model_validator(mode="after")
    def _unique_queries(self) -> ResearchPlan:
        seen: set[str] = set()
        for query in self.queries:
            key = query.q.lower()
            if key in seen:
                raise ValueError(f"query duplicada: {query.q!r}")
            seen.add(key)
        return self


# --------------------------------------------------------------------------
# 3. Evidencia
# --------------------------------------------------------------------------
class Source(BaseModel):
    n: int = Field(ge=1, le=20)
    id: str = Field(default="", max_length=24)
    url: str
    title: str = Field(min_length=1, max_length=300)
    domain: str = Field(default="", max_length=120)
    published: str | None = None
    authority: int = Field(default=-1, ge=-1, le=4)
    rerank: float = 0.0
    excerpt: str = ""
    content: str = ""
    fetched: bool = False
    is_pdf: bool = False

    @field_validator("url")
    @classmethod
    def _http_only(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError(f"url no citable: {value!r}")
        return value

    @model_validator(mode="after")
    def _fill_domain(self) -> Source:
        if not self.domain:
            netloc = urlparse(self.url).netloc.lower()
            self.domain = netloc.removeprefix("www.")
        if not self.id:
            self.id = hashlib.sha1(
                self.url.rstrip("/").lower().encode("utf-8")
            ).hexdigest()[:12]
        if not self.is_pdf:
            path = urlparse(self.url).path.lower()
            query = urlparse(self.url).query.lower()
            self.is_pdf = (
                path.endswith(".pdf")
                or "/pdf/" in path
                or "format=pdf" in query
                or "filetype=pdf" in query
            )
        return self

    @property
    def body(self) -> str:
        """Texto que se le entrega al modelo: contenido completo o resumen."""
        return (self.content or self.excerpt).strip()


class SourceSet(BaseModel):
    """Evidencia de una investigación. Es lo único con lo que puede redactar."""

    sources: list[Source] = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def _invariants(self) -> SourceSet:
        numbers = [s.n for s in self.sources]
        if len(numbers) != len(set(numbers)):
            raise ValueError("numeración de fuentes repetida")
        urls = [s.url.rstrip("/").lower() for s in self.sources]
        if len(urls) != len(set(urls)):
            raise ValueError("fuentes duplicadas por URL")
        if any(not s.body for s in self.sources):
            raise ValueError("fuente sin texto utilizable")
        return self

    def by_number(self) -> dict[int, Source]:
        return {s.n: s for s in self.sources}


# --------------------------------------------------------------------------
# 4. Respuesta
# --------------------------------------------------------------------------
class Citation(BaseModel):
    n: int
    title: str
    url: str
    domain: str


class ResearchAnswer(BaseModel):
    markdown: str = Field(min_length=1)
    citations: list[Citation] = Field(default_factory=list)
    confidence: Confidence = "media"
    limitations: list[str] = Field(default_factory=list, max_length=5)
    followups: list[str] = Field(default_factory=list, max_length=3)

    @field_validator("followups")
    @classmethod
    def _clean_followups(cls, value: list[str]) -> list[str]:
        return [q.strip() for q in value if q and q.strip()][:3]

    @model_validator(mode="after")
    def _no_ghost_citations(self) -> ResearchAnswer:
        used = {int(m) for m in CITATION_RE.findall(self.markdown)}
        declared = {c.n for c in self.citations}
        ghost = sorted(used - declared)
        if ghost:
            raise ValueError(f"citas sin fuente entregada: {ghost}")
        return self


# --------------------------------------------------------------------------
# 5. Verificación
# --------------------------------------------------------------------------
class ClaimCheck(BaseModel):
    claim: str = Field(min_length=3, max_length=400)
    supported: bool = False
    source_n: int | None = None
    severity: Severity = "ok"


class AuditResult(BaseModel):
    verdict: Verdict = "pass"
    unsupported: list[ClaimCheck] = Field(default_factory=list, max_length=20)
    notes: str = Field(default="", max_length=600)

    @model_validator(mode="after")
    def _coherent(self) -> AuditResult:
        bad = [c for c in self.unsupported if c.severity != "ok"]
        if self.verdict == "pass" and len(bad) >= 2:
            raise ValueError("veredicto 'pass' incoherente con afirmaciones no respaldadas")
        return self


# --------------------------------------------------------------------------
# 6. Entrega
# --------------------------------------------------------------------------
class Usage(BaseModel):
    llm_calls: int = 0
    searches: int = 0
    fetches: int = 0
    input_tokens_est: int = 0
    output_tokens_est: int = 0
    estimated_cost_usd: float = 0.0

    def merge(self, other: Usage) -> Usage:
        return Usage(
            llm_calls=self.llm_calls + other.llm_calls,
            searches=self.searches + other.searches,
            fetches=self.fetches + other.fetches,
            input_tokens_est=self.input_tokens_est + other.input_tokens_est,
            output_tokens_est=self.output_tokens_est + other.output_tokens_est,
            estimated_cost_usd=round(
                self.estimated_cost_usd + other.estimated_cost_usd, 6
            ),
        )


class ResearchResult(BaseModel):
    thread_id: str
    question: str
    mode: Mode
    plan: ResearchPlan
    answer: ResearchAnswer
    sources: list[Source]
    audit: AuditResult | None = None
    usage: Usage = Field(default_factory=Usage)
    elapsed_ms: int = 0
    cached: bool = False
    cache_age_seconds: int | None = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


# --------------------------------------------------------------------------
# Utilidades de contrato
# --------------------------------------------------------------------------
def sanitize_citations(
    markdown: str, sources: list[Source]
) -> tuple[str, list[Citation]]:
    """Elimina citas huérfanas y devuelve solo las fuentes realmente citadas.

    Aplicar antes de construir ResearchAnswer: el contrato de respuesta prohíbe
    citas que no resuelvan a una fuente entregada.
    """
    valid = {s.n: s for s in sources}
    used: set[int] = set()

    def _replace(match: re.Match[str]) -> str:
        number = int(match.group(1))
        if number in valid:
            used.add(number)
            return match.group(0)
        return ""

    cleaned = CITATION_RE.sub(_replace, markdown)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    cleaned = re.sub(r"[ \t]+([.,;:])", r"\1", cleaned).strip()
    citations = [
        Citation(
            n=valid[n].n,
            title=valid[n].title,
            url=valid[n].url,
            domain=valid[n].domain,
        )
        for n in sorted(used)
    ]
    return cleaned, citations


def abstain_answer(
    question: str, reason: str, sources: list[Source] | None = None, language: str = "es"
) -> ResearchAnswer:
    """Respuesta honesta cuando no hay evidencia suficiente (invariante I1/I4)."""
    found = sources or []
    if language == "es":
        lines = [
            "## No hay evidencia suficiente",
            "",
            (
                f"No pude verificar **{question.strip()}** con fuentes suficientes. "
                f"Motivo: {reason}"
            ),
            "",
        ]
        if found:
            lines.append("Esto es lo que sí encontré, sin afirmar nada que no esté respaldado:")
            lines.append("")
            for source in found[:4]:
                lines.append(f"- [{source.n}] {source.title} — {source.url}")
        lines.append("")
        lines.append(
            "Prefiero no responder a inventar. Prueba reformulando la pregunta, "
            "ampliando el modo de búsqueda o quitando filtros de dominio."
        )
        limitations = [reason]
        confidence: Confidence = "baja"
    else:
        lines = [
            "## Not enough evidence",
            "",
            (
                f"I could not verify **{question.strip()}** with sufficient sources. "
                f"Reason: {reason}"
            ),
        ]
        limitations = [reason]
        confidence = "baja"

    citations = [
        Citation(n=s.n, title=s.title, url=s.url, domain=s.domain) for s in found
    ]
    return ResearchAnswer(
        markdown="\n".join(lines),
        citations=citations,
        confidence=confidence,
        limitations=limitations,
    )
