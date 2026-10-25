from __future__ import annotations

import logging

from ..config import Settings
from .deepseek import DeepSeekClient
from .mock import MockClient

log = logging.getLogger("atalaya.client")


def build_client(settings: Settings):
    if settings.is_mock:
        log.warning("MODO SIMULADO activo: no se harán llamadas a DeepSeek")
        return MockClient(settings)
    log.info("cliente DeepSeek listo (modelos: %s, %s)", settings.model_fast, settings.model_deep)
    return DeepSeekClient(settings)
