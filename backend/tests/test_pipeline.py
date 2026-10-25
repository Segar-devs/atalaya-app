from __future__ import annotations

import pytest

from app.config import Settings
from app.contracts import ResearchRequest
from app.pipeline import orchestrator as orchestrator_module
from app.pipeline.orchestrator import Orchestrator
from app.pipeline.threads import ThreadStore
from app.services.mock import MockClient


def _orchestrator() -> Orchestrator:
    settings = Settings(mock_mode=True, threads_file="", deepseek_api_key="")
    return Orchestrator(MockClient(settings), settings, ThreadStore(None))


async def _collect(orch: Orchestrator, request: ResearchRequest) -> list[dict]:
    return [event async for event in orch.run(request)]


async def test_quick_mode_pipeline_shape() -> None:
    events = await _collect(_orchestrator(), ResearchRequest(question="¿Qué es RAG?", mode="quick"))
    kinds = [event["type"] for event in events]

    assert kinds[0] == "stage"
    assert "sources" in kinds
    assert "delta" in kinds
    assert kinds[-1] == "done"
    assert "verifying" not in {e.get("stage") for e in events if e["type"] == "stage"}

    result = events[-1]["result"]
    assert result["answer"]["citations"]
    source_numbers = {s["n"] for s in result["sources"]}
    cited = {c["n"] for c in result["answer"]["citations"]}
    assert cited <= source_numbers
    assert result["usage"]["searches"] >= 1
    assert "content" not in result["sources"][0]


async def test_deep_mode_verifies_and_marks_high_confidence() -> None:
    events = await _collect(
        _orchestrator(), ResearchRequest(question="¿Cómo funciona Perplexity?", mode="deep")
    )
    stages = [e.get("stage") for e in events if e["type"] == "stage"]
    assert stages[:5] == ["planning", "searching", "reading", "writing", "verifying"]

    audits = [e for e in events if e["type"] == "audit"]
    assert audits and audits[0]["verdict"] == "pass"

    result = events[-1]["result"]
    assert result["answer"]["confidence"] == "alta"
    assert result["audit"]["verdict"] == "pass"
    assert result["elapsed_ms"] >= 0


async def test_abstains_when_no_sources(monkeypatch: pytest.MonkeyPatch) -> None:
    async def no_results(*_args, **_kwargs):
        return [], 1

    monkeypatch.setattr(orchestrator_module, "search_all", no_results)
    events = await _collect(
        _orchestrator(), ResearchRequest(question="¿Un dato inexistente?", mode="deep")
    )

    stages = [e.get("stage") for e in events if e["type"] == "stage"]
    assert "abstaining" in stages
    result = events[-1]["result"]
    assert result["answer"]["markdown"].startswith("## No hay evidencia suficiente")
    assert result["answer"]["confidence"] == "baja"
    assert result["audit"]["verdict"] == "abstain"


async def test_thread_keeps_verified_turns() -> None:
    orch = _orchestrator()
    first = await _collect(orch, ResearchRequest(question="¿Qué es RAG?", mode="quick"))
    thread_id = first[-1]["result"]["thread_id"]

    second = await _collect(
        orch, ResearchRequest(question="¿Y las citas?", mode="quick", thread_id=thread_id)
    )
    assert second[-1]["result"]["thread_id"] == thread_id

    thread = orch.threads.get(thread_id)
    assert thread is not None
    assert len(thread.turns) == 2
    assert thread.turns[1].question == "¿Y las citas?"


async def test_stream_never_emits_done_after_error(monkeypatch: pytest.MonkeyPatch) -> None:
    async def boom(*_args, **_kwargs):
        raise RuntimeError("fallo simulado de búsqueda")

    monkeypatch.setattr(orchestrator_module, "search_all", boom)
    with pytest.raises(RuntimeError):
        await _collect(_orchestrator(), ResearchRequest(question="¿Falla?", mode="quick"))
