"""Typed settings, read from ORGRAG_* environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Every tunable of the API and the worker."""

    model_config = SettingsConfigDict(env_prefix="ORGRAG_", env_file=".env", extra="ignore")

    db_host: str = "db"
    db_port: int = 5432
    db_name: str = "postgres"
    db_pool_size: int = 12
    secrets_dir: Path = Path("/secrets")
    files_dir: Path = Path("/data/files")
    reports_dir: Path = Path("/app/reports")

    auth_url: str = "http://auth:9999"
    auth_issuer: str = "http://localhost:3100/auth/v1"
    auth_audience: str = "authenticated"
    site_url: str = "http://localhost:3100"

    ollama_url: str = "http://ollama:11434"
    llm_provider: Literal["ollama", "openai", "extractive"] = "ollama"
    llm_model: str = "qwen3.5:4b"
    llm_context: int = 6144
    llm_max_tokens: int = 500
    openai_base_url: str = "https://api.openai.com/v1"
    openai_api_key: str = ""

    embed_provider: Literal["ollama", "hashing"] = "ollama"
    embed_model: str = "qwen3-embedding:0.6b"

    rerank_model: str = "BAAI/bge-reranker-v2-m3"
    rerank_revision: str = "953dc6f6f85a1b2dbfca4c34a2796e7dde08d41e"
    rerank_enabled: bool = True
    rerank_candidates: int = 30
    context_chunks: int = 6
    min_relevance: float = 0.05

    device: Literal["auto", "cpu", "cuda"] = "auto"
    whisper_model: str = ""
    chat_per_minute: int = 20
    uploads_per_minute: int = 60
    max_document_mb: int = 50
    max_media_mb: int = 500
    clamav_host: str = ""
    log_level: str = "INFO"

    def secret(self, name: str) -> str:
        """Read one generated secret from the secrets directory."""
        return (self.secrets_dir / name).read_text(encoding="utf-8").strip()

    def dsn(self, role: Literal["api", "worker"]) -> str:
        """Build the connection string of a login role."""
        password = quote(self.secret(f"db_{role}_password"), safe="")
        return f"postgresql://orgrag_{role}:{password}@{self.db_host}:{self.db_port}/{self.db_name}"


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings."""
    return Settings()
