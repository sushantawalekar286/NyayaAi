from dataclasses import dataclass
from app.core.config import settings


@dataclass(frozen=True)
class NvidiaModelConfig:
    """Centralized NVIDIA NIM API endpoints, model IDs, and operational bounds."""

    base_url: str = settings.NVIDIA_BASE_URL.rstrip("/")
    chat_model: str = settings.NVIDIA_CHAT_MODEL
    embedding_model: str = settings.NVIDIA_EMBEDDING_MODEL
    rerank_model: str = settings.NVIDIA_RERANK_MODEL
    parse_model: str = settings.NVIDIA_PARSE_MODEL
    embedding_dimension: int = settings.NVIDIA_EMBEDDING_DIMENSION
    native_embedding_dimension: int = 2048
    connect_timeout: float = settings.NVIDIA_CONNECT_TIMEOUT
    read_timeout: float = settings.NVIDIA_READ_TIMEOUT
    max_retries: int = settings.NVIDIA_MAX_RETRIES
    max_output_tokens: int = settings.NVIDIA_MAX_OUTPUT_TOKENS
    max_embedding_chars: int = 8000

    @property
    def chat_completions_url(self) -> str:
        return f"{self.base_url}/chat/completions"

    @property
    def embeddings_url(self) -> str:
        return f"{self.base_url}/embeddings"


default_model_config = NvidiaModelConfig()
