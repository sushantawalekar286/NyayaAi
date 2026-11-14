import os
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment and .env."""

    PROJECT_NAME: str = "NyayaAI AI Service"
    VERSION: str = "0.1.0"
    APP_ENV: str = "development"
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    AI_SERVICE_SECRET: str | None = None

    # Google Gemini & Embeddings
    GEMINI_API_KEY: str | None = None
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-2"
    GEMINI_GENERATION_MODEL: str = "gemini-3.6-flash"
    EMBEDDING_DIMENSION: int = 768

    # Qdrant Vector Engine
    QDRANT_HOST: str = "localhost"
    QDRANT_PORT: int = 6333
    QDRANT_URL: str = "http://localhost:6333"
    QDRANT_API_KEY: str | None = None

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()
