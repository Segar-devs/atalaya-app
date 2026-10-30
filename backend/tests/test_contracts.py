from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.contracts import (
    AuditResult,
    Citation,
    ClaimCheck,
    ResearchAnswer,
    ResearchPlan,
    ResearchRequest,
    SearchQuery,
    Source,
    SourceSet,
    abstain_answer,
    sanitize_citations,
)


def _source(n: int = 1, url: str = "https://example.org/a") -> Source:
    return Source(
        n=n,
        url=url,
        title=f"Fuente {n}",
        excerpt="contenido suficiente para ser citable",
    )


def test_request_cannot_mix_allow_and_deny() -> None:
    with pytest.raises(ValidationError):
        ResearchRequest(
            question="¿Qué es RAG?",
            domains_allow=["arxiv.org"],
            domains_deny=["reddit.com"],
        )


def test_request_normalizes_whitespace() -> None:
    request = ResearchRequest(question="  ¿Qué   es   RAG?  ")
    assert request.question == "¿Qué es RAG?"


def test_plan_rejects_duplicate_queries() -> None:
    with pytest.raises(ValidationError):
        ResearchPlan(
            intent="probar duplicados",
            queries=[SearchQuery(q="rag pipeline"), SearchQuery(q="RAG PIPELINE")],
        )


def test_query_is_truncated_to_api_limit() -> None:
    query = SearchQuery(q="x" * 300)
    assert len(query.q) == 128


def test_plan_accepts_five_queries_and_rejects_six() -> None:
    five = [SearchQuery(q=f"consulta {i}") for i in range(5)]
    assert len(ResearchPlan(intent="intención", queries=five).queries) == 5
    with pytest.raises(ValidationError):
        ResearchPlan(intent="demasiadas", queries=[*five, SearchQuery(q="extra")])


def test_source_requires_http_url() -> None:
    with pytest.raises(ValidationError):
        Source(n=1, url="ftp://example.org/file", title="x", excerpt="y")


def test_source_fills_domain() -> None:
    source = _source(url="https://www.example.org/articulo")
    assert source.domain == "example.org"


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://example.org/paper.pdf", True),
        ("https://arxiv.org/pdf/1706.03762", True),
        ("https://example.org/document?format=pdf", True),
        ("https://example.org/articulo", False),
        ("https://example.org/pdf-viewer", False),
    ],
)
def test_source_detects_pdf(url: str, expected: bool) -> None:
    assert _source(url=url).is_pdf is expected


def test_source_set_rejects_duplicate_urls() -> None:
    with pytest.raises(ValidationError):
        SourceSet(
            sources=[
                _source(1, "https://example.org/a"),
                _source(2, "https://example.org/a/"),
            ]
        )


def test_source_set_rejects_empty_body() -> None:
    with pytest.raises(ValidationError):
        SourceSet(sources=[Source(n=1, url="https://example.org/a", title="x")])


def test_answer_rejects_ghost_citation() -> None:
    with pytest.raises(ValidationError):
        ResearchAnswer(
            markdown="Una afirmación [1] y otra inventada [7].",
            citations=[Citation(n=1, title="Fuente 1", url="https://a.org", domain="a.org")],
        )


def test_sanitize_removes_orphan_citations() -> None:
    sources = [_source(1), _source(2, "https://example.org/b")]
    cleaned, citations = sanitize_citations("Dato uno [1], dato falso [9].", sources)
    assert "[9]" not in cleaned
    assert [c.n for c in citations] == [1]


def test_sanitize_returns_only_used_sources() -> None:
    sources = [_source(1), _source(2, "https://example.org/b")]
    _, citations = sanitize_citations("Solo uso la primera [1].", sources)
    assert [c.n for c in citations] == [1]


def test_answer_requires_confidence_and_allows_empty_followups() -> None:
    answer = ResearchAnswer(markdown="Texto sin citas.", confidence="baja")
    assert answer.confidence == "baja"
    assert answer.followups == []


def test_audit_rejects_incoherent_pass() -> None:
    with pytest.raises(ValidationError):
        AuditResult(
            verdict="pass",
            unsupported=[
                ClaimCheck(
                    claim="afirmación inventada uno",
                    supported=False,
                    severity="unsupported",
                ),
                ClaimCheck(
                    claim="afirmación inventada dos",
                    supported=False,
                    severity="unsupported",
                ),
            ],
        )


def test_abstention_is_a_valid_answer() -> None:
    answer = abstain_answer("¿Cuánto costará X en 2040?", "no hay datos", [_source(1)])
    assert answer.confidence == "baja"
    assert answer.markdown.startswith("## No hay evidencia suficiente")
    assert answer.citations[0].n == 1
