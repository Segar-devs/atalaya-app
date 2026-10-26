"""Taxonomía de errores del backend.

El cliente móvil necesita algo más que un 500: necesita saber *qué* pasó y si
reintentar sirve. Todo error sale con la misma forma:

    {"error": {"code": "...", "message": "...", "retryable": false}}

y en SSE como un evento:

    {"type": "error", "code": "...", "message": "...", "retryable": false}
"""

from __future__ import annotations

from enum import StrEnum


class ErrorCode(StrEnum):
    UNAUTHORIZED = "unauthorized"
    RATE_LIMITED = "rate_limited"
    INVALID_REQUEST = "invalid_request"
    NOT_FOUND = "not_found"
    INVALID_API_KEY = "invalid_api_key"
    INSUFFICIENT_BALANCE = "insufficient_balance"
    BUDGET_EXCEEDED = "budget_exceeded"
    SOURCE_UNAVAILABLE = "source_unavailable"
    UPSTREAM_TIMEOUT = "upstream_timeout"
    UPSTREAM_UNAVAILABLE = "upstream_unavailable"
    PIPELINE_ERROR = "pipeline_error"
    INTERNAL_ERROR = "internal_error"


class AppError(Exception):
    def __init__(
        self,
        code: ErrorCode | str,
        message: str,
        *,
        status: int = 502,
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.code = code if isinstance(code, ErrorCode) else ErrorCode(code)
        self.message = message
        self.status = status
        self.retryable = retryable

    def to_dict(self) -> dict:
        return {
            "code": self.code.value,
            "message": self.message,
            "retryable": self.retryable,
        }

    def to_event(self) -> dict:
        return {"type": "error", **self.to_dict()}


def from_exception(exc: Exception) -> AppError:
    """Traduce cualquier excepción a un error con código accionable."""
    from .services.deepseek import DeepSeekError  # import local: evita ciclos

    if isinstance(exc, AppError):
        return exc

    if isinstance(exc, DeepSeekError):
        status = exc.status or 0
        if status == 401:
            return AppError(
                ErrorCode.INVALID_API_KEY,
                "la clave de DeepSeek no es válida; revísala en backend/.env",
            )
        if status == 402:
            return AppError(
                ErrorCode.INSUFFICIENT_BALANCE,
                "saldo insuficiente en DeepSeek; recarga la cuenta para investigar",
            )
        if status == 403:
            return AppError(
                ErrorCode.INVALID_API_KEY,
                "DeepSeek rechazó la petición (403); revisa la clave y su estado",
            )
        if status == 429:
            return AppError(
                ErrorCode.RATE_LIMITED,
                "DeepSeek está limitando las peticiones; intenta en unos segundos",
                retryable=True,
            )
        if status == 408:
            return AppError(
                ErrorCode.UPSTREAM_TIMEOUT,
                "DeepSeek tardó demasiado en responder",
                retryable=True,
            )
        if status >= 500:
            return AppError(
                ErrorCode.UPSTREAM_UNAVAILABLE,
                "DeepSeek no está disponible ahora mismo",
                retryable=True,
            )
        if "sin respuesta tras reintentos" in str(exc):
            return AppError(
                ErrorCode.UPSTREAM_TIMEOUT,
                "DeepSeek no respondió tras varios intentos",
                retryable=True,
            )
        return AppError(ErrorCode.PIPELINE_ERROR, str(exc)[:300], retryable=exc.retryable)

    return AppError(ErrorCode.INTERNAL_ERROR, "error interno del motor de investigación")
