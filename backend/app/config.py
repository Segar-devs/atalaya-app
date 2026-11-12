from __future__ import annotations

from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"

    # Alias de modelo: el pipeline pide "fast" o "deep", no nombres concretos.
    model_fast: str = "deepseek-flash"
    model_deep: str = "deepseek-v4-pro"

    mock_mode: bool = False
    request_timeout: float = 180.0
    stream_timeout: float = 300.0
    retry_base_delay: float = 0.6

    # Seguridad: token único que debe enviar la app.
    api_token: str = Field(
        default="",
        validation_alias=AliasChoices("ATALAYA_TOKEN", "API_TOKEN"),
    )
    # Abrir el backend sin token (solo desarrollo). En producción debe ser False.
    allow_insecure: bool = Field(
        default=False,
        validation_alias=AliasChoices("ALLOW_INSECURE", "ATALAYA_ALLOW_OPEN"),
    )

    # Protección de coste (una investigación = varias llamadas al modelo).
    max_concurrent_research: int = 2
    rate_limit_per_minute: int = 8

    cors_origins: str = ""
    threads_file: str = "data/threads.json"

    # Caché de investigaciones completas (0 desactiva).
    cache_ttl_seconds: int = 21_600
    cache_max_entries: int = 100

    # Protección de gasto y almacenes auxiliares.
    daily_budget_usd: float = 2.0
    spend_file: str = "data/spend.json"
    feedback_file: str = "data/feedback.jsonl"
    content_ttl_seconds: int = 86_400
    content_max_entries: int = 200

    # Concurrencia hacia la API (Search permite 100 QPS, Fetch 25 QPS y además
    # un QPS por dominio; nos quedamos muy por debajo).
    search_concurrency: int = 5
    fetch_concurrency: int = 3
    max_sources: int = 8

    @property
    def is_mock(self) -> bool:
        """Sin clave no hay forma de investigar: caemos en modo simulado."""
        return self.mock_mode or not self.deepseek_api_key.strip()

    @property
    def auth_required(self) -> bool:
        return bool(self.api_token.strip())

    @property
    def origins(self) -> list[str]:
        raw = self.cors_origins.strip()
        if raw == "*":
            return ["*"]
        return [item.strip() for item in raw.split(",") if item.strip()]

    @property
    def threads_path(self) -> Path | None:
        return Path(self.threads_file) if self.threads_file.strip() else None


def get_settings() -> Settings:
    return Settings()
