import os
from typing import List
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

APPROVED_NVIDIA_CHAT_MODELS: List[str] = [
    "nvidia/nemotron-3.5-bolt-e4b",
]

APPROVED_NVIDIA_EMBEDDING_MODELS: List[str] = [
    "nvidia/nemotron-3.5-embed-1b",
    "nvidia/nemotron-3.5-embed-8b",
]

APPROVED_NVIDIA_RERANK_MODELS: List[str] = [
    "nvidia/nemotron-3.5-rerank-8b",
]

APPROVED_EMBEDDING_DIMENSIONS: List[int] = [128, 256, 512, 1024, 2048]


class Settings(BaseSettings):
    """Application configuration loaded from environment and .env."""

    PROJECT_NAME: str = "NyayaAI AI Service"
    VERSION: str = "0.2.0"
    APP_ENV: str = "development"
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    AI_SERVICE_SECRET: str = ""
    VOICE_SESSION_SECRET: str | None = None

    # NVIDIA Nemotron API Configuration
    NVIDIA_API_KEY: str | None = None
    NVIDIA_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    NVIDIA_CHAT_MODEL: str = "nvidia/nemotron-3.5-bolt-e4b"
    NVIDIA_EMBEDDING_MODEL: str = "nvidia/nemotron-3.5-embed-1b"
    NVIDIA_RERANK_MODEL: str = "nvidia/nemotron-3.5-rerank-8b"
    NVIDIA_PARSE_MODEL: str = "nvidia/nemotron-3.5-parse"
    NVIDIA_CONNECT_TIMEOUT: float = 10.0
    NVIDIA_READ_TIMEOUT: float = 45.0
    NVIDIA_MAX_RETRIES: int = 2
    NVIDIA_MAX_OUTPUT_TOKENS: int = 2048
    NVIDIA_EMBEDDING_DIMENSION: int = 2048

    # Voice Configuration
    ENABLE_SERVER_TTS: bool = False
    VOICE_TTS_SAMPLE_RATE: int = 24000
    VOICE_ENGINE_MODE: str = "auto"  # auto | gemini_live | local_pcm
    GEMINI_API_KEY: str | None = None
    GEMINI_LIVE_MODEL: str = "gemini-2.5-flash-native-audio-preview-12-2025"
    GEMINI_LIVE_VOICE: str = "Kore"

    # Qdrant Vector Engine
    QDRANT_HOST: str = "localhost"
    QDRANT_PORT: int = 6333
    QDRANT_URL: str = "http://localhost:6333"
    QDRANT_API_KEY: str | None = None

    # Dual Legal Knowledge Base Deployment Corpus Context
    NYAYA_DEPLOYMENT_CORPUS: str = "ACADEMIC_NON_COMMERCIAL"

    @field_validator("NYAYA_DEPLOYMENT_CORPUS")
    @classmethod
    def validate_deployment_corpus(cls, v: str) -> str:
        from app.core.legal_corpus import normalize_corpus_id
        return normalize_corpus_id(v, strict=True)

    @field_validator("NVIDIA_CHAT_MODEL")
    @classmethod
    def validate_chat_model(cls, v: str) -> str:
        if not v or not isinstance(v, str) or not v.strip():
            raise ValueError("NVIDIA_CHAT_MODEL cannot be empty.")
        clean = v.strip()
        if clean not in APPROVED_NVIDIA_CHAT_MODELS:
            raise ValueError(
                f"Unsupported NVIDIA_CHAT_MODEL '{v}'. "
                f"Approved models: {', '.join(APPROVED_NVIDIA_CHAT_MODELS)}"
            )
        return clean

    @field_validator("NVIDIA_EMBEDDING_MODEL")
    @classmethod
    def validate_embedding_model(cls, v: str) -> str:
        if not v or not isinstance(v, str) or not v.strip():
            raise ValueError("NVIDIA_EMBEDDING_MODEL cannot be empty.")
        clean = v.strip()
        if clean not in APPROVED_NVIDIA_EMBEDDING_MODELS:
            raise ValueError(
                f"Unsupported NVIDIA_EMBEDDING_MODEL '{v}'. "
                f"Approved models: {', '.join(APPROVED_NVIDIA_EMBEDDING_MODELS)}"
            )
        return clean

    @field_validator("NVIDIA_EMBEDDING_DIMENSION")
    @classmethod
    def validate_embedding_dimension(cls, v: int) -> int:
        if v not in APPROVED_EMBEDDING_DIMENSIONS:
            raise ValueError(
                f"Invalid NVIDIA_EMBEDDING_DIMENSION {v}. "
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
