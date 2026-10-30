from __future__ import annotations

import logging
import uuid
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .api.export import router as export_router
from .api.extras import router as extras_router
from .api.research import router as research_router
from .config import Settings, get_settings
from .content_store import ContentStore
from .errors import AppError, ErrorCode
from .feedback import FeedbackStore
from .limiter import RateLimiter
from .pipeline.orchestrator import Orchestrator
from .pipeline.threads import ThreadStore
from .services import build_client
from .spend import SpendTracker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-7s %(name)s :: %(message)s",
)
log = logging.getLogger("atalaya")


def _resolve(value: str) -> Path | None:
    if not value.strip():
        return None
    path = Path(value)
    if not path.is_absolute():
        path = Path(__file__).resolve().parent.parent / path
    return path


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    app = FastAPI(
        title="Atalaya",
        version=__version__,
        description=(
            "Motor de investigación web con contratos por etapa "
            "y verificación de evidencia."
        ),
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    threads = ThreadStore(_resolve(settings.threads_file), max_threads=200)
    limiter = RateLimiter(
        concurrency=settings.max_concurrent_research,
        per_minute=settings.rate_limit_per_minute,
    )
    spend = SpendTracker(_resolve(settings.spend_file), settings.daily_budget_usd)
    content = ContentStore(settings.content_ttl_seconds, settings.content_max_entries)
    feedback = FeedbackStore(_resolve(settings.feedback_file))

    app.state.settings = settings
    app.state.threads = threads
    app.state.limiter = limiter
    app.state.spend = spend
    app.state.content = content
    app.state.feedback = feedback
    app.state.orchestrator = Orchestrator(
        build_client(settings), settings, threads, spend=spend, content=content
    )

    # ------------------------------------------------------------------
    # Formato único de error: {"error": {"code", "message", "retryable"}}
    # ------------------------------------------------------------------
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status, content={"error": exc.to_dict()}
        )

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = [
            {
                "field": ".".join(str(part) for part in error["loc"][1:]),
                "message": error["msg"],
            }
            for error in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": ErrorCode.INVALID_REQUEST.value,
                    "message": "petición inválida",
                    "retryable": False,
                    "fields": fields,
                }
            },
        )

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:
        log.exception("error no controlado")
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": ErrorCode.INTERNAL_ERROR.value,
                    "message": "error interno del motor de investigación",
                    "retryable": False,
                }
            },
        )

    @app.middleware("http")
    async def _request_id(request: Request, call_next):
        request.state.request_id = uuid.uuid4().hex[:12]
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        return response

    app.include_router(research_router)
    app.include_router(extras_router)
    app.include_router(export_router)

    @app.get("/")
    async def root() -> dict:
        return {
            "name": "Atalaya",
            "version": __version__,
            "docs": "/docs",
            "mode": "mock" if settings.is_mock else "live",
        }

    if not settings.auth_required:
        log.warning(
            "SIN TOKEN: cualquiera en tu red puede usar el backend y gastar saldo. "
            "Define ATALAYA_TOKEN en backend/.env"
        )
    log.info(
        "Atalaya %s listo | modo=%s | token=%s | hilos=%s | presupuesto=%s",
        __version__,
        "simulado" if settings.is_mock else "real",
        "sí" if settings.auth_required else "NO",
        "memoria" if _resolve(settings.threads_file) is None else _resolve(settings.threads_file),
        f"${settings.daily_budget_usd:.2f}/día" if settings.daily_budget_usd > 0 else "sin límite",
    )
    return app


app = create_app()
