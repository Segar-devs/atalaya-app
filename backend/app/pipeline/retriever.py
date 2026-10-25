"""Recuperación y selección de evidencia (contrato 3)."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from ..contracts import ResearchPlan, ResearchRequest, Source
from ..policies import DEFAULT_DENY_DOMAINS, ModePolicy

log = logging.getLogger("atalaya.retriever")


@dataclass
class RetrievalOutcome:
    sources: list[Source] = field(default_factory=list)
    searches: int = 0
    fetches: int = 0
    notes: list[str] = field(default_factory=list)


def _canonical(url: str) -> str:
    parts = urlsplit(url.strip())
    query = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if not k.lower().startswith("utm_")
        and k.lower() not in {"fbclid", "gclid", "ref", "source"}
    ]
    return urlunsplit(
        (parts.scheme, parts.netloc.lower(), parts.path.rstrip("/"), urlencode(query), "")
    )


def _domain(url: str) -> str:
    return urlsplit(url).netloc.lower().removeprefix("www.")


def _parse_date(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


def _score(item: dict, now: datetime) -> float:
    score = float(item.get("rerank_score") or 0.0)
    authority = item.get("authority")
    if isinstance(authority, int) and authority >= 0:
        score += 0.12 * authority
    published = _parse_date(item.get("date"))
    if published:
        age_days = max(0, (now - published).days)
        if age_days <= 30:
            score += 0.35
        elif age_days <= 365:
            score += 0.12
    return score


def _allowed(domain: str, request: ResearchRequest) -> bool:
    if request.domains_allow:
        return any(domain == d or domain.endswith("." + d) for d in request.domains_allow)
    denied = set(request.domains_deny) | DEFAULT_DENY_DOMAINS
    return not any(domain == d or domain.endswith("." + d) for d in denied)


async def search_all(
    client,
    plan: ResearchPlan,
    request: ResearchRequest,
    policy: ModePolicy,
    concurrency: int = 5,
) -> tuple[list[dict], int]:
    semaphore = asyncio.Semaphore(max(1, concurrency))

    async def one(query: str) -> list[dict]:
        async with semaphore:
            try:
                return await client.search(
                    query,
                    count=policy.results_per_query,
                    need_content=True,
                    ori_question=request.question,
                )
            except Exception as exc:  # una búsqueda caída no tumba la investigación
                log.warning("búsqueda fallida %r: %s", query, exc)
                return []

    batches = await asyncio.gather(*(one(q.q) for q in plan.queries))
    merged: list[dict] = []
    for batch in batches:
        merged.extend(batch)
    return merged, len(plan.queries)


def select_sources(
    raw: list[dict], request: ResearchRequest, policy: ModePolicy
) -> list[Source]:
    """Deduplica, puntúa, filtra y limita la evidencia que verá el modelo."""
    now = datetime.now(UTC)
    best: dict[str, tuple[float, dict]] = {}

    for item in raw:
        url = item.get("url")
        title = item.get("title")
        if not isinstance(url, str) or not isinstance(title, str) or not title.strip():
            continue
        if not url.startswith(("http://", "https://")):
            continue
        domain = _domain(url)
        if not domain or not _allowed(domain, request):
            continue
        rerank = item.get("rerank_score")
        if isinstance(rerank, (int, float)) and rerank < policy.min_rerank:
            continue
        authority = item.get("authority")
        if (
            policy.min_authority >= 0
            and isinstance(authority, int)
            and authority >= 0
            and authority < policy.min_authority
        ):
            continue
        body = str(item.get("summary") or item.get("content") or item.get("snippet") or "")
        if len(body.strip()) < 80:
            continue

        key = _canonical(url)
        score = _score(item, now)
        if key not in best or score > best[key][0]:
            best[key] = (score, item)

    ranked = sorted(best.values(), key=lambda pair: pair[0], reverse=True)
    selected: list[dict] = []
    per_domain: dict[str, int] = {}
    for _score_value, item in ranked:
        domain = _domain(str(item["url"]))
        if per_domain.get(domain, 0) >= policy.domain_cap:
            continue
        per_domain[domain] = per_domain.get(domain, 0) + 1
        selected.append(item)
        if len(selected) >= policy.source_budget:
            break

    sources: list[Source] = []
    for index, item in enumerate(selected, start=1):
        content = str(item.get("content") or "")
        excerpt = str(item.get("summary") or item.get("snippet") or content[:1000])
        sources.append(
            Source(
                n=index,
                url=str(item["url"]),
                title=str(item["title"])[:300],
                published=str(item.get("date")) if item.get("date") else None,
                authority=(
                    int(item["authority"])
                    if isinstance(item.get("authority"), int)
                    else -1
                ),
                rerank=float(item.get("rerank_score") or 0.0),
                excerpt=excerpt[:4000],
                content=content[:8000],
                fetched=False,
            )
        )
    return sources


async def read_missing(
    client, sources: list[Source], policy: ModePolicy, concurrency: int = 3
) -> tuple[list[Source], int]:
    """Lee el contenido completo de las fuentes que llegaron solo con resumen."""
    candidates = [s for s in sources if len(s.content) < 400][: policy.fetch_top]
    if not candidates:
        return sources, 0

    semaphore = asyncio.Semaphore(max(1, concurrency))

    async def read(source: Source) -> Source:
        async with semaphore:
            try:
                page = await client.fetch(source.url)
            except Exception as exc:
                log.warning("fetch fallido %s: %s", source.url, exc)
                return source
            content = str(page.get("content") or "")
            if len(content) < 200:
                return source
            return source.model_copy(
                update={
                    "content": content[:8000],
                    "fetched": True,
                    "title": source.title or str(page.get("title") or source.url),
                }
            )

    updated = await asyncio.gather(*(read(s) for s in candidates))
    replacements = {s.url: s for s in updated}
    return [replacements.get(s.url, s) for s in sources], len(candidates)


async def retrieve(
    client, plan: ResearchPlan, request: ResearchRequest, policy: ModePolicy
) -> RetrievalOutcome:
    raw, searches = await search_all(client, plan, request, policy)
    selected = select_sources(raw, request, policy)
    if not selected:
        return RetrievalOutcome(sources=[], searches=searches, notes=["sin resultados utilizables"])
    read, fetches = await read_missing(client, selected, policy)
    usable = [s for s in read if s.body]
    for index, source in enumerate(usable, start=1):
        source.n = index
    return RetrievalOutcome(sources=usable, searches=searches, fetches=fetches)
