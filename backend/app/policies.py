"""Políticas por dominio.

Aquí vive la parte "domain-orchestrated" de la arquitectura: cada modo es un
pipeline distinto, no un prompt distinto. Cambian las queries, el presupuesto de
fuentes, el modelo, el esfuerzo de razonamiento y la dureza de la verificación.
"""

from __future__ import annotations

from dataclasses import dataclass

from .contracts import Mode


@dataclass(frozen=True, slots=True)
class ModePolicy:
    max_queries: int          # cuántas búsquedas puede planificar
    results_per_query: int    # resultados pedidos a la Search API
    source_budget: int        # fuentes máximas que llegan al modelo
    min_sources: int          # por debajo de esto -> abstención (I1)
    min_rerank: float         # descarta resultados de baja relevancia
    min_authority: int        # -1 = no filtrar
    fetch_top: int            # cuántas fuentes se leen completas
    model: str                # alias: "fast" | "deep"
    thinking: bool
    effort: str               # low | high | max
    audit: bool
    reaudit: bool             # re-verificar tras reparar
    plan_with_llm: bool
    max_answer_words: int
    domain_cap: int           # máximo de fuentes por dominio
    query_suffix: str = ""
    recency_days: int | None = None
    max_repairs: int = 1
    # Presupuesto de salida. Con thinking activado, el razonamiento consume de
    # este presupuesto: si es corto, la respuesta llega vacía (finish=length).
    max_output_tokens: int = 8000


POLICIES: dict[Mode, ModePolicy] = {
    # Rápido: una búsqueda directa, sin planificación LLM ni auditoría.
    "quick": ModePolicy(
        max_queries=1,
        results_per_query=6,
        source_budget=4,
        min_sources=1,
        min_rerank=1.0,
        min_authority=-1,
        fetch_top=2,
        model="fast",
        thinking=False,
        effort="low",
        audit=False,
        reaudit=False,
        plan_with_llm=False,
        max_answer_words=250,
        domain_cap=2,
        max_repairs=0,
        max_output_tokens=3500,
    ),
    # Profundo: el modo por defecto. Varias queries, auditoría y una reparación.
    "deep": ModePolicy(
        max_queries=4,
        results_per_query=8,
        source_budget=8,
        min_sources=2,
        min_rerank=1.5,
        min_authority=-1,
        fetch_top=5,
        model="fast",
        thinking=True,
        effort="high",
        audit=True,
        reaudit=True,
        plan_with_llm=True,
        max_answer_words=650,
        domain_cap=2,
        max_repairs=1,
        max_output_tokens=16000,
    ),
    # Académico: solo repositorios y editoriales científicas, autoridad alta.
    "academic": ModePolicy(
        max_queries=3,
        results_per_query=8,
        source_budget=8,
        min_sources=2,
        min_rerank=1.5,
        min_authority=2,
        fetch_top=6,
        model="deep",
        thinking=True,
        effort="high",
        audit=True,
        reaudit=True,
        plan_with_llm=True,
        max_answer_words=800,
        domain_cap=2,
        query_suffix=(
            " site:arxiv.org OR site:nature.com OR site:science.org"
            " OR site:pubmed.ncbi.nlm.nih.gov OR site:acm.org"
        ),
        max_repairs=1,
        max_output_tokens=16000,
    ),
    # Noticias: ventana de 7 días y respuesta más corta.
    "news": ModePolicy(
        max_queries=2,
        results_per_query=8,
        source_budget=6,
        min_sources=2,
        min_rerank=1.2,
        min_authority=-1,
        fetch_top=4,
        model="fast",
        thinking=False,
        effort="low",
        audit=True,
        reaudit=False,
        plan_with_llm=True,
        max_answer_words=450,
        domain_cap=2,
        recency_days=7,
        max_repairs=1,
        max_output_tokens=8000,
    ),
}


# Metadatos para la app: etiquetas, descripción y latencia típica medida.
MODE_META: dict[Mode, dict[str, object]] = {
    "quick": {
        "label": "Rápido",
        "summary": "Una búsqueda directa. Sin verificación: para datos simples.",
        "seconds": [7, 10],
    },
    "deep": {
        "label": "Profundo",
        "summary": "Varias búsquedas, lectura de fuentes y verificación de cada afirmación.",
        "seconds": [30, 50],
    },
    "academic": {
        "label": "Académico",
        "summary": "Solo literatura científica y editoriales (arXiv, Nature, PubMed…).",
        "seconds": [45, 60],
    },
    "news": {
        "label": "Noticias",
        "summary": "Últimos 7 días, centrado en hechos recientes.",
        "seconds": [10, 20],
    },
}


# Dominios que nunca son buena evidencia para una investigación, salvo que el
# usuario los pida explícitamente.
DEFAULT_DENY_DOMAINS = {
    "pinterest.com",
    "quora.com",
    "facebook.com",
    "instagram.com",
    "tiktok.com",
    "x.com",
    "twitter.com",
}


def get_policy(mode: Mode) -> ModePolicy:
    return POLICIES[mode]
