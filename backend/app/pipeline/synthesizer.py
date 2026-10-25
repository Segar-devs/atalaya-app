"""Redacción con evidencia y reparación (contrato 4)."""

from __future__ import annotations

from collections.abc import AsyncIterator

from ..contracts import ResearchRequest, Source
from ..policies import ModePolicy
from . import prompts


def build_messages(
    request: ResearchRequest,
    sources: list[Source],
    policy: ModePolicy,
    history: str = "",
) -> list[dict]:
    return [
        {
            "role": "system",
            "content": prompts.synth_system(request.language, policy.max_answer_words),
        },
        {
            "role": "user",
            "content": prompts.synth_user(
                request.question, sources, history, language=request.language
            ),
        },
    ]


def build_repair_messages(
    request: ResearchRequest,
    sources: list[Source],
    policy: ModePolicy,
    draft: str,
    unsupported: list[str],
    history: str = "",
) -> list[dict]:
    messages = build_messages(request, sources, policy, history)
    messages.append({"role": "assistant", "content": draft})
    messages.append({"role": "user", "content": prompts.repair_user(unsupported)})
    return messages


async def stream_draft(
    client, messages: list[dict], policy: ModePolicy, *, purpose: str = "answer"
) -> AsyncIterator[tuple[str, str]]:
    async for chunk in client.stream(
        messages,
        model=policy.model,
        thinking=policy.thinking,
        effort=policy.effort,
        max_tokens=min(32000, policy.max_output_tokens),
        purpose=purpose,
    ):
        yield chunk
