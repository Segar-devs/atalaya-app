"""Verificación de evidencia (contrato 5): la etapa que evita inventar."""

from __future__ import annotations

import logging

from pydantic import BaseModel, Field, ValidationError

from ..contracts import AuditResult, ClaimCheck, ResearchRequest, Source
from ..services.deepseek import DeepSeekError, parse_json_object
from . import prompts

log = logging.getLogger("atalaya.auditor")


class FollowupSet(BaseModel):
    questions: list[str] = Field(default_factory=list, max_length=6)


async def audit_answer(
    client, request: ResearchRequest, markdown: str, sources: list[Source]
) -> AuditResult | None:
    """Devuelve None si la verificación no se pudo ejecutar (nunca finge un pass)."""
    user = (
        f"PREGUNTA DEL USUARIO:\n{request.question}\n\n"
        f"BORRADOR A VERIFICAR:\n{markdown}\n\n"
        f"FUENTES PERMITIDAS ({len(sources)}):\n\n"
        f"{prompts.sources_block(sources, limit=1800)}\n"
        "Devuelve el JSON del veredicto."
    )
    messages = [
        {"role": "system", "content": prompts.AUDITOR_SYSTEM},
        {"role": "user", "content": user},
    ]
    try:
        raw = await client.complete(
            messages,
            model="fast",
            thinking=False,
            json_mode=True,
            max_tokens=1200,
            temperature=0.0,
            purpose="audit",
        )
        data = parse_json_object(raw)
        claims: list[ClaimCheck] = []
        for item in data.get("unsupported") or []:
            if not isinstance(item, dict):
                continue
            claim = str(item.get("claim") or "").strip()
            if len(claim) < 3:
                continue
            severity = item.get("severity")
            claims.append(
                ClaimCheck(
                    claim=claim[:400],
                    supported=bool(item.get("supported", False)),
                    source_n=item.get("source_n")
                    if isinstance(item.get("source_n"), int)
                    else None,
                    severity=(
                        severity
                        if severity in {"ok", "weak", "unsupported"}
                        else "unsupported"
                    ),
                )
            )
        verdict = data.get("verdict")
        if verdict not in {"pass", "repair", "abstain"}:
            verdict = "repair" if claims else "pass"
        # Coherencia: nunca aceptar un "pass" con varias afirmaciones sin respaldo,
        # ni un "repair" sin nada que reparar. Evita abortar la auditoría entera.
        bad = [claim for claim in claims if claim.severity != "ok"]
        if verdict == "pass" and len(bad) >= 2:
            verdict = "repair"
        elif verdict == "repair" and not bad:
            verdict = "pass"
        return AuditResult(
            verdict=verdict,
            unsupported=claims[:20],
            notes=str(data.get("notes") or "")[:600],
        )
    except (DeepSeekError, ValidationError, ValueError, KeyError) as exc:
        log.warning("auditoría no disponible: %s", exc)
        return None


async def make_followups(
    client, request: ResearchRequest, markdown: str
) -> list[str]:
    messages = [
        {"role": "system", "content": prompts.FOLLOWUPS_SYSTEM},
        {
            "role": "user",
            "content": (
                f"IDIOMA: {prompts.language_name(request.language)}\n"
                f"PREGUNTA:\n{request.question}\n\n"
                f"RESPUESTA:\n{markdown[:3000]}"
            ),
        },
    ]
    try:
        raw = await client.complete(
            messages,
            model="fast",
            thinking=False,
            json_mode=True,
            max_tokens=300,
            temperature=0.4,
            purpose="followups",
        )
        data = parse_json_object(raw)
        raw_questions = data.get("questions") or data.get("followups") or []
        seen: set[str] = set()
        result: list[str] = []
        for item in raw_questions:
            text = " ".join(str(item).split())[:120]
            if len(text) < 8 or text.lower() in seen:
                continue
            seen.add(text.lower())
            result.append(text)
        return result[:3]
    except (DeepSeekError, ValueError):
        return []
