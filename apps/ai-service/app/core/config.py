import os
from typing import List
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

APPROVED_GENERATION_MODELS: List[str] = [
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
]

APPROVED_EMBEDDING_MODELS: List[str] = [
    "gemini-embedding-2",
    "gemini-embedding-001",
]

APPROVED_EMBEDDING_DIMENSIONS: List[int] = [768, 1536, 3072]


class Settings(BaseSettings):
    """Application configuration loaded from environment and .env."""

    PROJECT_NAME: str = "NyayaAI AI Service"
    VERSION: str = "0.1.0"
    APP_ENV: str = "development"
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    AI_SERVICE_SECRET: str = "nyaya-ai-local-dev-secret"

    # Google Gemini & Embeddings
    GEMINI_API_KEY: str | None = None
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-2"
    GEMINI_GENERATION_MODEL: str = "gemini-3.8-flash"
    EMBEDDING_DIMENSION: int = 768

    # Qdrant Vector Engine
    QDRANT_HOST: str = "localhost"
    QDRANT_PORT: int = 6333
    QDRANT_URL: str = "http://localhost:6333"
    QDRANT_API_KEY: str | None = None

    @field_validator("GEMINI_GENERATION_MODEL")
    @classmethod
    def validate_generation_model(cls, v: str) -> str:
        if not v or not isinstance(v, str) or not v.strip():
            raise ValueError("GEMINI_GENERATION_MODEL cannot be empty.")
        clean = v.strip().lower()
        if clean not in APPROVED_GENERATION_MODELS:
            raise ValueError(
                f"Unsupported GEMINI_GENERATION_MODEL '{v}'. "
                f"Approved models: {', '.join(APPROVED_GENERATION_MODELS)}"
            )
        return clean

    @field_validator("GEMINI_EMBEDDING_MODEL")
    @classmethod
    def validate_embedding_model(cls, v: str) -> str:
        if not v or not isinstance(v, str) or not v.strip():
            raise ValueError("GEMINI_EMBEDDING_MODEL cannot be empty.")
        clean = v.strip().lower()
        if clean not in APPROVED_EMBEDDING_MODELS:
            raise ValueError(
                f"Unsupported GEMINI_EMBEDDING_MODEL '{v}'. "
                f"Approved models: {', '.join(APPROVED_EMBEDDING_MODELS)}"
            )
        return clean

    @field_validator("EMBEDDING_DIMENSION")
    @classmethod
    def validate_embedding_dimension(cls, v: int) -> int:
        if v not in APPROVED_EMBEDDING_DIMENSIONS:
            raise ValueError(
                f"Invalid EMBEDDING_DIMENSION {v}. "
                f"Approved dimensions: {APPROVED_EMBEDDING_DIMENSIONS}"
            )
        return v

    _env_path: str = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))

    model_config = SettingsConfigDict(
        env_file=(_env_path, ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()
