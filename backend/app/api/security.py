"""Autenticación por token compartido.

Es una app personal: no hay usuarios ni sesiones. Un único token en `.env`
protege el backend de que cualquiera en la misma red (o cualquier web abierta en
el navegador) gaste tu saldo de DeepSeek.

Si `ATALAYA_TOKEN` está vacío, el backend queda abierto (solo para desarrollo) y
avisa al arrancar.
"""

from __future__ import annotations

import secrets

from fastapi import Header, Request

from ..errors import AppError, ErrorCode


def _provided(x_atalaya_token: str | None, authorization: str | None) -> str:
    if x_atalaya_token and x_atalaya_token.strip():
        return x_atalaya_token.strip()
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return ""


async def require_token(
    request: Request,
    x_atalaya_token: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> None:
    expected = request.app.state.settings.api_token.strip()
    if not expected:
        return
    provided = _provided(x_atalaya_token, authorization)
    if not provided or not secrets.compare_digest(provided, expected):
        raise AppError(
            ErrorCode.UNAUTHORIZED,
            "token de acceso ausente o inválido (cabecera X-Atalaya-Token)",
            status=401,
        )
