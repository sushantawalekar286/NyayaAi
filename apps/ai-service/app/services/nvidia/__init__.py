"""Central NVIDIA Nemotron provider package for NyayaAI."""
from app.services.nvidia.nvidia_model_config import NvidiaModelConfig, default_model_config
from app.services.nvidia.nvidia_error_handler import (
    NvidiaProviderError,
    NvidiaAuthError,
    NvidiaAccessError,
    NvidiaRateLimitError,
    NvidiaTimeoutError,
    NvidiaUnavailableError,
    NvidiaBadRequestError,
    NvidiaMalformedResponseError,
    NvidiaMissingCredentialsError,
    classify_nvidia_exception,
)
from app.services.nvidia.nvidia_client import NvidiaClient, default_nvidia_client
from app.services.nvidia.nvidia_generation_service import (
    NvidiaGenerationService,
    default_nvidia_generation_service,
)
from app.services.nvidia.nvidia_embedding_service import (
    NvidiaEmbeddingService,
    default_nvidia_embedding_service,
)

__all__ = [
    "NvidiaModelConfig",
    "default_model_config",
    "NvidiaProviderError",
    "NvidiaAuthError",
    "NvidiaAccessError",
    "NvidiaRateLimitError",
    "NvidiaTimeoutError",
    "NvidiaUnavailableError",
    "NvidiaBadRequestError",
    "NvidiaMalformedResponseError",
    "NvidiaMissingCredentialsError",
    "classify_nvidia_exception",
    "NvidiaClient",
    "default_nvidia_client",
    "NvidiaGenerationService",
    "default_nvidia_generation_service",
    "NvidiaEmbeddingService",
    "default_nvidia_embedding_service",
]
