"""Orquestador: el pipeline completo, contrato a contrato.

Planificar -> Buscar -> Leer -> Redactar -> Verificar -> (Reparar) -> Entregar

Emite eventos para SSE. Ningún evento `done` se envía si se rompió un invariante:
en ese caso se envía una abstención honesta.
"""

from __future__ import annotations

import hashlib
import json
import logging
import time
from collections.abc import AsyncIterator
from datetime import date, timedelta

from ..cache import ResultCache
from ..config import Settings
from ..content_store import ContentStore
from ..contracts import (
    AuditResult,
    Citation,
    Confidence,
    ResearchAnswer,
    ResearchPlan,
    ResearchRequest,
    ResearchResult,
    Source,
    Usage,
    abstain_answer,
    sanitize_citations,
)
from ..errors import AppError, ErrorCode
from ..policies import get_policy
from ..spend import SpendTracker
from .auditor import audit_answer, make_followups
from .planner import build_plan
from .retriever import read_missing, search_all, select_sources
from .synthesizer import build_messages, build_repair_messages, stream_draft
from .threads import Thread, ThreadStore

log = logging.getLogger("atalaya.orchestrator")

# Precios conservadores (hora pico) en USD por millón de tokens.
_PRICES = {
    "fast": (0.28, 1.13),
    "deep": (1.27, 3.80),
}
_TOOL_COST = 0.00075  # por búsqueda o fetch exitoso


def _stage(stage: str, detail: str = "") -> dict:
    return {"type": "stage", "stage": stage, "detail": detail}


def _estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4)


def _cost(usage: Usage, model_alias: str) -> float:
    price_in, price_out = _PRICES.get(model_alias, _PRICES["fast"])
    tokens = (
        usage.input_tokens_est / 1_000_000 * price_in
        + usage.output_tokens_est / 1_000_000 * price_out
    )
    tools = (usage.searches + usage.fetches) * _TOOL_COST
    return round(tokens + tools, 6)


class Orchestrator:
    def __init__(
        self,
        client,
        settings: Settings,
        threads: ThreadStore,
        *,
        spend: SpendTracker | None = None,
        content: ContentStore | None = None,
    ) -> None:
        self.client = client
        self.settings = settings
        self.threads = threads
        self.spend = spend
        self.content = content
        self.cache = ResultCache(
            ttl_seconds=settings.cache_ttl_seconds,
            max_entries=settings.cache_max_entries,
        )

    # ------------------------------------------------------------------ run
    async def run(self, request: ResearchRequest) -> AsyncIterator[dict]:
        started = time.perf_counter()
        if self.spend and not self.spend.can_spend():
            limit = self.spend.daily_limit_usd
            money = f"${limit:.2f}" if limit >= 0.01 else f"${limit:.4f}"
            raise AppError(
                ErrorCode.BUDGET_EXCEEDED,
                (
                    f"límite diario de {money} alcanzado. "
                    "Mañana se reinicia o súbelo en backend/.env"
                ),
                status=429,
            )
        policy = get_policy(request.mode)
        usage = Usage()
        history = self.threads.context(request.thread_id)
        thread = self.threads.ensure(request.thread_id)

        # Las noticias caducan pronto y su clave debe incluir la ventana real de
        # recencia (que depende de la fecha), no solo `after` del cliente.
        cache_ttl = 900 if request.mode == "news" else self.settings.cache_ttl_seconds
        recency_cutoff = ""
        if policy.recency_days:
            recency_cutoff = (date.today() - timedelta(days=policy.recency_days)).isoformat()

        cache_key = ResultCache.make_key(
            request.question.lower(),
            request.mode,
            request.language,
            sorted(request.domains_allow),
            sorted(request.domains_deny),
            request.after,
            recency_cutoff,
            history,
        )
        hit = self.cache.get(cache_key)
        if hit is not None:
            stored, age_seconds = hit
            async for event in self._replay(
                stored, request, thread, age_seconds, started
            ):
                yield event
            return

        # 1. Plan (contrato 2)
        yield _stage("planning", "interpretando la pregunta")
        plan = await build_plan(self.client, request, policy, history)
        if policy.plan_with_llm:
            usage.llm_calls += 1
            usage.input_tokens_est += _estimate_tokens(request.question) + 400
            usage.output_tokens_est += 200
        yield {
            "type": "plan",
            "intent": plan.intent,
            "queries": [q.q for q in plan.queries],
            "simplified": plan.simplified,
            "caveats": plan.caveats,
        }

        # 2. Buscar
        yield _stage("searching", f"{len(plan.queries)} consultas en paralelo")
        raw, searches = await search_all(
            self.client, plan, request, policy, self.settings.search_concurrency
        )
        usage.searches += searches

        # 3. Seleccionar y leer (contrato 3)
        sources = select_sources(raw, request, policy)
        if sources:
            to_read = min(len(sources), policy.fetch_top)
            yield _stage("reading", f"leyendo {to_read} fuentes")
            sources, fetches = await read_missing(
                self.client, sources, policy, self.settings.fetch_concurrency
            )
            usage.fetches += fetches
            sources = [s for s in sources if s.body]
            for index, source in enumerate(sources, start=1):
                source.n = index

        self._register_content(sources)

        if len(sources) < policy.min_sources:
            reason = (
                "no encontré resultados utilizables"
                if not sources
                else f"solo encontré {len(sources)} fuente(s) y el modo {request.mode} "
                f"exige al menos {policy.min_sources}"
            )
            async for event in self._abstain(
                request, plan, sources, usage, started, thread.id, reason
            ):
                yield event
            return

        yield {
            "type": "sources",
            "sources": [s.model_dump(exclude={"content"}) for s in sources],
        }

        # 4. Redactar (contrato 4)
        yield _stage("writing", f"redactando con {len(sources)} fuentes")
        messages = build_messages(request, sources, policy, history)
        usage.input_tokens_est += _estimate_tokens(
            "".join(str(m.get("content", "")) for m in messages)
        )
        draft, reasoning, finish = "", 0, ""
        async for kind, chunk in stream_draft(self.client, messages, policy):
            if kind == "text":
                draft += chunk
                yield {"type": "delta", "text": chunk}
            elif kind == "reasoning":
                reasoning += len(chunk)
                if reasoning // 1200 > (reasoning - len(chunk)) // 1200:
                    yield {"type": "thinking", "chars": reasoning}
            elif kind == "finish":
                finish = chunk
        usage.llm_calls += 1
        usage.output_tokens_est += _estimate_tokens(draft)

        cleaned, citations = sanitize_citations(draft, sources)
        if not cleaned.strip():
            reason = (
                "el modelo no generó texto "
                f"(finish={finish or 'desconocido'}, razonamiento={reasoning} caracteres). "
                "Suele indicar que el razonamiento agotó el presupuesto de salida; "
                "prueba con una pregunta más concreta o el modo rápido"
            )
            log.warning("borrador vacío: %s", reason)
            async for event in self._abstain(
                request, plan, sources, usage, started, thread.id, reason
            ):
                yield event
            return
        answer = self._answer(cleaned, citations, "media", plan)

        # 5. Verificar (contrato 5)
        audit: AuditResult | None = None
        if policy.audit:
            yield _stage("verifying", "comprobando que cada afirmación esté respaldada")
            audit = await audit_answer(self.client, request, cleaned, sources)
            usage.llm_calls += 1
            usage.input_tokens_est += _estimate_tokens(cleaned) + 2500
            usage.output_tokens_est += 300
            yield self._audit_event(audit)

            repairs = 0
            while (
                audit is not None
                and audit.verdict == "repair"
                and repairs < policy.max_repairs
            ):
                repairs += 1
                unsupported = [c.claim for c in audit.unsupported if c.severity != "ok"]
                yield _stage("repairing", f"corrigiendo {len(unsupported)} afirmación(es)")
                yield {"type": "reset"}

                repair_messages = build_repair_messages(
                    request, sources, policy, cleaned, unsupported, history
                )
                repair_draft = ""
                async for kind, chunk in stream_draft(
                    self.client, repair_messages, policy, purpose="repair"
                ):
                    if kind == "text":
                        repair_draft += chunk
                        yield {"type": "delta", "text": chunk}
                usage.llm_calls += 1
                usage.output_tokens_est += _estimate_tokens(repair_draft)

                if not repair_draft.strip():
                    log.warning("reparación vacía; conservo el borrador anterior")
                    answer.limitations = [
                        *answer.limitations,
                        (
                            "La corrección automática no produjo texto; "
                            "se mantiene el borrador original."
                        ),
                    ][:5]
                    break

                cleaned, citations = sanitize_citations(repair_draft, sources)
                answer = self._answer(cleaned, citations, "media", plan)

                if policy.reaudit:
                    yield _stage("verifying", "re-verificando la corrección")
                    audit = await audit_answer(self.client, request, cleaned, sources)
                    usage.llm_calls += 1
                    yield self._audit_event(audit)
                else:
                    audit = AuditResult(verdict="pass", notes="reparado sin re-auditoría")

            if audit is not None and audit.verdict == "abstain":
                reason = audit.notes or "la evidencia no sostiene el núcleo de la respuesta"
                async for event in self._abstain(
                    request, plan, sources, usage, started, thread.id, reason
                ):
                    yield event
                return

            answer = self._apply_audit(answer, audit)

        # 6. Preguntas de seguimiento y entrega
        answer.followups = await make_followups(self.client, request, answer.markdown)
        if answer.followups:
            usage.llm_calls += 1

        usage.estimated_cost_usd = _cost(usage, policy.model)
        result = ResearchResult(
            thread_id=thread.id,
            question=request.question,
            mode=request.mode,
            plan=plan,
            answer=answer,
            sources=sources,
            audit=audit,
            usage=usage,
            elapsed_ms=int((time.perf_counter() - started) * 1000),
        )
        self.threads.append(
            thread.id,
            question=request.question,
            answer=answer.markdown,
            citations=answer.citations,
            mode=request.mode,
            confidence=answer.confidence,
        )
        snapshot = _result_payload(result)
        snapshot.pop("thread_id", None)
        snapshot.pop("created_at", None)
        self.cache.set(cache_key, snapshot, ttl_seconds=cache_ttl)
        if self.spend:
            self.spend.record(usage.estimated_cost_usd)
        _log_metrics(result, audit, plan, sources, usage, abstained=False)
        yield {"type": "done", "result": _result_payload(result)}

    # ------------------------------------------------------------- helpers
    def _register_content(self, sources: list[Source]) -> None:
        """Guarda el texto extraído para que la app pueda leerlo sin salir."""
        if not self.content:
            return
        for source in sources:
            body = source.body
            if body:
                self.content.put(source.id, source.title, source.url, body)

    async def _replay(
        self,
        stored: dict,
        request: ResearchRequest,
        thread: Thread,
        age_seconds: int,
        started: float,
    ) -> AsyncIterator[dict]:
        """Reemite un resultado cacheado con el mismo contrato de eventos."""
        plan = ResearchPlan.model_validate(stored["plan"])
        answer = ResearchAnswer.model_validate(stored["answer"])
        sources = [Source.model_validate(item) for item in stored.get("sources", [])]
        audit = (
            AuditResult.model_validate(stored["audit"]) if stored.get("audit") else None
        )
        log.info(
            "cache hit q_hash=%s mode=%s age=%ss",
            hashlib.sha256(request.question.encode("utf-8")).hexdigest()[:12],
            request.mode,
            age_seconds,
        )
        yield {"type": "cached", "age_seconds": age_seconds}
        yield {
            "type": "plan",
            "intent": plan.intent,
            "queries": [q.q for q in plan.queries],
            "simplified": plan.simplified,
            "caveats": plan.caveats,
        }
        yield {
            "type": "sources",
            "sources": [s.model_dump(exclude={"content"}) for s in sources],
        }
        yield {"type": "delta", "text": answer.markdown}

        result = ResearchResult(
            thread_id=thread.id,
            question=request.question,
            mode=request.mode,
            plan=plan,
            answer=answer,
            sources=sources,
            audit=audit,
            usage=Usage(),
            elapsed_ms=int((time.perf_counter() - started) * 1000),
            cached=True,
            cache_age_seconds=age_seconds,
        )
        self.threads.append(
            thread.id,
            question=request.question,
            answer=answer.markdown,
            citations=answer.citations,
            mode=request.mode,
            confidence=answer.confidence,
        )
        _log_metrics(result, audit, plan, sources, result.usage, abstained=False)
        yield {"type": "done", "result": _result_payload(result)}

    def _answer(
        self, markdown: str, citations: list[Citation], confidence: Confidence, plan: ResearchPlan
    ) -> ResearchAnswer:
        limitations = list(plan.caveats[:2])
        return ResearchAnswer(
            markdown=markdown or "No se pudo generar una respuesta con la evidencia disponible.",
            citations=citations,
            confidence=confidence,
            limitations=limitations,
        )

    def _audit_event(self, audit: AuditResult | None) -> dict:
        if audit is None:
            return {
                "type": "audit",
                "verdict": "unavailable",
                "unsupported": [],
                "notes": "la verificación no se pudo ejecutar",
            }
        return {
            "type": "audit",
            "verdict": audit.verdict,
            "unsupported": [
                {"claim": c.claim, "severity": c.severity}
                for c in audit.unsupported
                if c.severity != "ok"
            ],
            "notes": audit.notes,
        }

    def _apply_audit(self, answer: ResearchAnswer, audit: AuditResult | None) -> ResearchAnswer:
        if audit is None:
            answer.limitations = [
                *answer.limitations,
                "No se pudo ejecutar la verificación automática de esta respuesta.",
            ][:5]
            return answer

        pending = [c for c in audit.unsupported if c.severity != "ok"]
        if audit.verdict == "pass" and not pending:
            answer.confidence = "alta"
        elif audit.verdict == "pass":
            answer.confidence = "media"
        else:
            answer.confidence = "baja"
        if pending:
            answer.limitations = [
                *answer.limitations,
                *[f"Sin verificar: {c.claim[:140]}" for c in pending[:2]],
            ][:5]
        return answer

    async def _abstain(
        self,
        request: ResearchRequest,
        plan: ResearchPlan,
        sources: list[Source],
        usage: Usage,
        started: float,
        thread_id: str,
        reason: str,
    ) -> AsyncIterator[dict]:
        yield _stage("abstaining", "no hay evidencia suficiente")
        if sources:
            yield {
                "type": "sources",
                "sources": [s.model_dump(exclude={"content"}) for s in sources],
            }
        answer = abstain_answer(request.question, reason, sources, request.language)
        yield {"type": "reset"}
        for chunk in _chunks(answer.markdown, 90):
            yield {"type": "delta", "text": chunk}

        usage.estimated_cost_usd = _cost(usage, get_policy(request.mode).model)
        if self.spend:
            self.spend.record(usage.estimated_cost_usd)
        result = ResearchResult(
            thread_id=thread_id,
            question=request.question,
            mode=request.mode,
            plan=plan,
            answer=answer,
            sources=sources,
            audit=AuditResult(verdict="abstain", notes=reason),
            usage=usage,
            elapsed_ms=int((time.perf_counter() - started) * 1000),
        )
        self.threads.append(
            thread_id,
            question=request.question,
            answer=answer.markdown,
            citations=answer.citations,
            mode=request.mode,
            confidence=answer.confidence,
        )
        _log_metrics(result, result.audit, plan, sources, usage, abstained=True)
        yield {"type": "done", "result": _result_payload(result)}


def _chunks(text: str, size: int):
    for index in range(0, len(text), size):
        yield text[index : index + size]


def _result_payload(result: ResearchResult) -> dict:
    """Serializa sin el contenido completo de las fuentes (payload liviano)."""
    data = result.model_dump(mode="json", exclude={"sources"})
    data["sources"] = [
        source.model_dump(mode="json", exclude={"content"}) for source in result.sources
    ]
    return data


def _log_metrics(
    result: ResearchResult,
    audit: AuditResult | None,
    plan: ResearchPlan,
    sources: list[Source],
    usage: Usage,
    *,
    abstained: bool,
) -> None:
    """Una línea JSON por investigación: la base de las futuras evals.

    No se registra la pregunta en claro (privacidad), solo su hash.
    """
    payload = {
        "event": "research_done",
        "q_hash": hashlib.sha256(result.question.encode("utf-8")).hexdigest()[:12],
        "mode": result.mode,
        "ms": result.elapsed_ms,
        "sources": len(sources),
        "citations": len(result.answer.citations),
        "audit": audit.verdict if audit else "none",
        "confidence": result.answer.confidence,
        "searches": usage.searches,
        "fetches": usage.fetches,
        "llm_calls": usage.llm_calls,
        "cost_usd": usage.estimated_cost_usd,
        "simplified": plan.simplified,
        "abstained": abstained,
        "cached": result.cached,
    }
    log.info("METRICS %s", json.dumps(payload, ensure_ascii=False))
