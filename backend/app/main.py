from __future__ import annotations

import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .api.research import router as research_router
from .config import Settings, get_settings
from .pipeline.orchestrator import Orchestrator
from .pipeline.threads import ThreadStore
from .services import build_client

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-7s %(name)s :: %(message)s",
)
log = logging.getLogger("atalaya")


def _threads_path(settings: Settings) -> Path | None:
    if not settings.threads_file.strip():
        return None
    path = Path(settings.threads_file)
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

    threads = ThreadStore(_threads_path(settings), max_threads=200)
    app.state.settings = settings
    app.state.threads = threads
    app.state.orchestrator = Orchestrator(build_client(settings), settings, threads)

    app.include_router(research_router)

    @app.get("/")
    async def root() -> dict:
        return {
            "name": "Atalaya",
            "version": __version__,
            "docs": "/docs",
            "mode": "mock" if settings.is_mock else "live",
        }

    log.info(
        "Atalaya %s listo | modo=%s | hilos=%s",
        __version__,
        "simulado" if settings.is_mock else "real",
        "memoria" if _threads_path(settings) is None else _threads_path(settings),
    )
    return app


app = create_app()
