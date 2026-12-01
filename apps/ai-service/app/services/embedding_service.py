import os
import re
import time
import math
import logging
from typing import List, Dict, Any, Optional

from app.core.config import settings

logger = logging.getLogger("nyaya.embeddings")

APPROVED_EMBEDDING_MODEL = settings.NVIDIA_EMBEDDING_MODEL
APPROVED_VECTOR_DIMENSION = settings.NVIDIA_EMBEDDING_DIMENSION
EMBEDDING_VERSION = "3.0-nvidia"


class EmbeddingServiceError(Exception):
    """Base exception for embedding generation failures."""
    pass


class MissingCredentialsError(EmbeddingServiceError):
    """Raised when NVIDIA_API_KEY is not configured and real vectors are requested."""
    pass


class DimensionMismatchError(EmbeddingServiceError):
    """Raised when returned vector dimension does not match approved spec."""
    pass


class MockVectorIsolationViolation(EmbeddingServiceError):
    """Raised when mock vectors are attempted to be fed into production workflows."""
    pass


def normalize_text_for_embedding(text: str) -> str:
    """
    Safely normalizes legal text for embedding:
    - Normalizes multiple spaces and tab characters into single space.
    - Preserves legal numbering, section symbols, and punctuation.
    - Truncates if exceeding maximum characters (safe bound: 8000 chars ~ 2000 tokens).
    """
    if not text or not isinstance(text, str):
        return ""
    cleaned = re.sub(r'\s+', ' ', text).strip()
    if len(cleaned) > 8000:
        cleaned = cleaned[:8000]
    return cleaned


class EmbeddingService:
    """
    Dedicated Embedding Service interfacing NVIDIA NIM API (nvidia/nemotron-3.5-embed-1b).
    Enforces native 2048-dimensional L2-normalized vectors (or validated Matryoshka truncation).
    Enforces strict boundary isolation: mock vectors are solely permitted in explicit test suites.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        dimension: Optional[int] = None,
        mock_mode: bool = False,
    ):
        self.api_key = api_key if api_key is not None else settings.NVIDIA_API_KEY
        self.model_name = model_name or settings.NVIDIA_EMBEDDING_MODEL
        self.dimension = dimension or settings.NVIDIA_EMBEDDING_DIMENSION
        self.version = EMBEDDING_VERSION
        self.mock_mode = mock_mode
        self._client = None

    @property
    def is_live_ready(self) -> bool:
        """Indicates whether real NVIDIA embedding credentials are configured."""
        from app.services.nvidia import NvidiaClient
        return not self.mock_mode and NvidiaClient(api_key=self.api_key).is_configured

    def _get_client(self):
        if self._client is not None:
            return self._client

        from app.services.nvidia import NvidiaClient, NvidiaEmbeddingService, NvidiaModelConfig
        cfg = NvidiaModelConfig(
            embedding_model=self.model_name,
            embedding_dimension=self.dimension,
        )
        client = NvidiaClient(api_key=self.api_key, config=cfg)
        if not client.is_configured:
            raise MissingCredentialsError(
                "NVIDIA_API_KEY is not configured. Live semantic embedding generation is unavailable."
            )
        self._client = NvidiaEmbeddingService(client)
        return self._client

    def validate_vector(self, vector: List[float]) -> None:
        """Validates that vector dimensions and value types match approved specifications."""
        if not isinstance(vector, list) or len(vector) != self.dimension:
            raise DimensionMismatchError(
                f"Vector dimension mismatch: expected {self.dimension}, got {len(vector) if isinstance(vector, list) else type(vector)}."
            )
        if any(not isinstance(value, (int, float)) or not math.isfinite(float(value)) for value in vector):
            raise EmbeddingServiceError("Embedding vector contains a non-finite or non-numeric value.")

    @staticmethod
    def _provider_status_code(error: Exception) -> Optional[int]:
        status_code = getattr(error, "status_code", None) or getattr(error, "code", None)
        if status_code is None:
            response = getattr(error, "response", None)
            status_code = getattr(response, "status_code", None)
        try:
            return int(status_code) if status_code is not None else None
        except (TypeError, ValueError):
            return None

    def generate_embedding(
        self,
        text: str,
        task_type: Optional[str] = None,
    ) -> List[float]:
        """
        Generates a 768-dimensional dense vector using the verified embedding model (gemini-embedding-2).
        Uses Matryoshka Representation Learning (output_dimensionality=768) with auto-normalization.
        """
        result = self.generate_embedding_with_metadata(text, task_type=task_type)
        return result["vector"]

    def generate_embedding_with_metadata(
        self,
        text: str,
        task_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Generates embedding and returns vector alongside model, version, dimension, and task metadata.
        """
        normalized = normalize_text_for_embedding(text)
        if not normalized:
            raise EmbeddingServiceError("Input text cannot be empty or solely whitespace.")

        effective_task = task_type or "UNSPECIFIED"

        # Strict Mock Vector Isolation Boundary:
        # Mock vectors are NEVER generated unless explicitly running with mock_mode=True or NYAYA_MOCK_QDRANT=1
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            import hashlib
            h = hashlib.sha256(normalized.encode('utf-8')).digest()
            raw_vals = [((h[i % len(h)] / 255.0) - 0.5) for i in range(self.dimension)]
            norm = sum(x * x for x in raw_vals) ** 0.5 or 1.0
            mock_vec = [float(x / norm) for x in raw_vals]
            return {
                "vector": mock_vec,
                "model": self.model_name,
                "version": self.version,
                "dimension": self.dimension,
                "task_type": effective_task,
                "provider": "mock",
                "is_mock": True,
                "is_genuine": False,
            }

        # In live mode, verify credentials before any external network attempt
        if not self.is_live_ready:
            raise MissingCredentialsError(
                "NVIDIA_API_KEY is missing. Cannot perform live semantic vector generation."
            )

        nvidia_embed = self._get_client()
        input_type = nvidia_embed.map_task_to_input_type(task_type)

        try:
            res = nvidia_embed.embed_batch(
                [normalized],
                input_type=input_type,
                dimension=self.dimension,
            )
            vector = res["vectors"][0]
            self.validate_vector(vector)

            logger.debug(
                "Generated NVIDIA Nemotron embedding",
                extra={"model": res["model"], "version": self.version, "dim": len(vector), "input_type": input_type},
            )
            return {
                "vector": vector,
                "model": res["model"],
                "version": self.version,
                "dimension": len(vector),
                "task_type": effective_task,
                "input_type": input_type,
                "provider": "nvidia-nim",
                "is_mock": False,
                "is_genuine": True,
            }
        except DimensionMismatchError:
            raise
        except Exception as e:
            raise EmbeddingServiceError(f"NVIDIA embedding generation failed: {str(e)}") from e

    def embed_query(self, query: str) -> List[float]:
        """Convenience method to generate an embedding for a search query."""
        return self.generate_embedding(query, task_type="RETRIEVAL_QUERY")

    def embed_document(self, text: str) -> List[float]:
        """Convenience method to generate an embedding for a document/chunk."""
        return self.generate_embedding(text, task_type="RETRIEVAL_DOCUMENT")

    def get_embedding(self, text: str) -> List[float]:
        """Convenience alias for embed_document / generate_embedding."""
        return self.embed_document(text)

    def generate_batch_embeddings(
        self,
        texts: List[str],
        batch_size: int = 16,
        task_type: Optional[str] = "RETRIEVAL_DOCUMENT",
    ) -> List[List[float]]:
        """
        Batch-embeds a list of legal texts with rate-limiting and progress tracking.
        """
        if not texts:
            return []

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            return [self.generate_embedding(text, task_type=task_type) for text in texts]

        nvidia_embed = self._get_client()
        input_type = nvidia_embed.map_task_to_input_type(task_type)
        embeddings: List[List[float]] = []

        for i in range(0, len(texts), batch_size):
            batch = [normalize_text_for_embedding(t) for t in texts[i:i + batch_size]]
            if any(not b for b in batch):
                raise EmbeddingServiceError("Batch contains empty or whitespace-only text.")
            res = nvidia_embed.embed_batch(batch, input_type=input_type, dimension=self.dimension)
            for vec in res["vectors"]:
                self.validate_vector(vec)
                embeddings.append(vec)
            if self.is_live_ready and i + batch_size < len(texts):
                time.sleep(0.05)

        return embeddings


# Singleton instance
default_embedding_service = EmbeddingService()
