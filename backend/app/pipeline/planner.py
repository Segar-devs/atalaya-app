from __future__ import annotations

import logging

from ..contracts import ResearchPlan, ResearchRequest, SearchQuery
from ..policies import ModePolicy
from ..services.deepseek import DeepSeekError, parse_json_object
from . import prompts

log = logging.getLogger("atalaya.planner")

_SCHEMA_HINT = """Devuelve SOLO un objeto JSON con esta forma exacta:
{
  "intent": "una frase con lo que realmente pide el usuario",
  "language": "es",
  "queries": [
    {"q": "consulta de búsqueda", "kind": "primary|secondary|verification", "rationale": "por qué"}
  ],
  "caveats": ["ambigüedad detectada, si la hay"]
}"""

_MODE_HINT = {
    "quick": "Haz UNA sola búsqueda, la más directa posible.",
    "deep": (
        "Haz entre 2 y 4 búsquedas que cubran ángulos distintos: la consulta "
        "principal, datos o cifras concretas, y contraste o crítica."
    ),
    "academic": (
        "Haz entre 2 y 3 búsquedas centradas en literatura científica. "
        "No añadas operadores site:/lang:/after:, el sistema los agrega."
    ),
    "news": (
        "Haz 1 o 2 búsquedas sobre lo más reciente. "
        "No añadas operadores after:/site:, el sistema los agrega."
    ),
}


async def build_plan(
    client,
    request: ResearchRequest,
    policy: ModePolicy,
    history: str = "",
) -> ResearchPlan:
    """Contrato 2: plan de investigación validado."""
    if not policy.plan_with_llm:
        return _single_query_plan(request, policy, simplified=False)

    messages = [
        {"role": "system", "content": prompts.PLANNER_SYSTEM},
        {
            "role": "user",
            "content": (
                f"Fecha de hoy: {prompts.today()}\n"
                f"Modo: {request.mode}\n"
                f"Idioma de la respuesta: {prompts.language_name(request.language)}\n"
                f"Pregunta del usuario: {request.question}\n"
                f"{history}\n"
                f"Instrucción del modo: {_MODE_HINT[request.mode]}\n"
                f"Máximo de consultas: {policy.max_queries}. "
                f"Cada consulta debe tener 120 caracteres o menos, sin comillas "
                f"ni URLs.\n\n{_SCHEMA_HINT}"
            ),
        },
    ]
    try:
        raw = await client.complete(
            messages, model="fast", thinking=False, json_mode=True,
            max_tokens=700, purpose="plan",
        )
        data = parse_json_object(raw)
        queries = [
            SearchQuery(
                q=_decorate(str(item.get("q", "")), policy, request),
                kind=item.get("kind", "primary"),
                rationale=str(item.get("rationale", ""))[:180],
            )
            for item in data.get("queries", [])
            if isinstance(item, dict) and str(item.get("q", "")).strip()
        ][: policy.max_queries]
        plan = ResearchPlan(
            intent=str(data.get("intent") or request.question)[:300],
            language=request.language,
            queries=queries,
            caveats=[str(c)[:160] for c in (data.get("caveats") or [])][:3],
        )
        return plan
    except (DeepSeekError, ValueError) as exc:
        log.warning("planificación fallida, uso plan simplificado: %s", exc)
        return _single_query_plan(request, policy, reason=str(exc))


def _single_query_plan(
    request: ResearchRequest,
    policy: ModePolicy,
    reason: str = "",
    *,
    simplified: bool = True,
) -> ResearchPlan:
    caveats: list[str] = []
    if simplified:
        caveats.append("plan simplificado: una sola búsqueda directa")
        if reason:
            caveats.append(f"motivo: {reason[:120]}")
    return ResearchPlan(
        intent=request.question,
        language=request.language,
        queries=[
            SearchQuery(
                q=_decorate(request.question, policy, request),
                kind="primary",
                rationale="consulta directa",
            )
        ],
        caveats=caveats,
        simplified=simplified,
    )


def _decorate(query: str, policy: ModePolicy, request: ResearchRequest) -> str:
    """Añade filtros del modo respetando el límite de 128 caracteres."""
    base = " ".join(query.split())
    suffix = policy.query_suffix
    if policy.recency_days:
        from datetime import date, timedelta

        cutoff = date.today() - timedelta(days=policy.recency_days)
        suffix += f" after:{cutoff.isoformat()}"
    for blocked in request.domains_deny:
        suffix += f" -site:{blocked}"
    if request.domains_allow:
        suffix += " " + " OR ".join(f"site:{d}" for d in request.domains_allow[:5])

    if not suffix:
        return base[:128]
    # Recortar primero el sufijo si es enorme: perder el último filtro es mejor
    # que perder el final de la consulta por truncamiento ciego.
    if len(suffix) > 116:
        suffix = suffix[:116].rsplit(" ", 1)[0]
    room = max(10, 128 - len(suffix) - 1)
    return (base[:room] + suffix)[:128]
