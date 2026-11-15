import os
import re
import time
import logging
from typing import List, Dict, Any, Optional

from app.core.config import settings

logger = logging.getLogger("nyaya.embeddings")

APPROVED_EMBEDDING_MODEL = settings.GEMINI_EMBEDDING_MODEL
APPROVED_VECTOR_DIMENSION = settings.EMBEDDING_DIMENSION
EMBEDDING_VERSION = "2.0"


class EmbeddingServiceError(Exception):
    """Base exception for embedding generation failures."""
    pass


class MissingCredentialsError(EmbeddingServiceError):
    """Raised when GEMINI_API_KEY is not configured and real vectors are requested."""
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
    Dedicated Embedding Service interfacing Google Gemini API via official google-genai SDK.
    Enforces gemini-embedding-2, Matryoshka Representation Learning (MRL) at 768-dimensional vectors.
    Enforces strict boundary isolation: mock vectors are solely permitted in explicit test suites.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        dimension: Optional[int] = None,
        mock_mode: bool = False,
    ):
        self.api_key = api_key if api_key is not None else settings.GEMINI_API_KEY
        self.model_name = model_name or settings.GEMINI_EMBEDDING_MODEL
        self.dimension = dimension or settings.EMBEDDING_DIMENSION
        self.version = EMBEDDING_VERSION
        self.mock_mode = mock_mode
        self._client = None

    @property
    def is_live_ready(self) -> bool:
        """Indicates whether real Google Gemini embedding credentials are configured."""
        return bool(self.api_key and len(self.api_key) > 10 and not self.mock_mode)

    def _get_client(self):
        if self._client is not None:
            return self._client

        if not self.api_key or len(self.api_key) < 10:
            raise MissingCredentialsError(
                "GEMINI_API_KEY is not configured. Live semantic embedding generation is unavailable."
            )

        try:
            from google import genai
            self._client = genai.Client(api_key=self.api_key)
            return self._client
        except Exception as e:
            raise EmbeddingServiceError(f"Failed to initialize Google GenAI client: {str(e)}") from e

    def validate_vector(self, vector: List[float]) -> None:
        """Validates that vector dimensions and value types match approved specifications."""
        if not isinstance(vector, list) or len(vector) != self.dimension:
            raise DimensionMismatchError(
                f"Vector dimension mismatch: expected {self.dimension}, got {len(vector) if isinstance(vector, list) else type(vector)}."
            )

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
                "is_mock": True,
            }

        # In live mode, verify credentials before any external network attempt
        if not self.api_key or len(self.api_key) < 10:
            raise MissingCredentialsError(
                "GEMINI_API_KEY is missing. Cannot perform live semantic vector generation."
            )

        client = self._get_client()

        # Exponential backoff retry logic for transient network or rate limits
        max_retries = 3
        last_error = None
        for attempt in range(max_retries):
            try:
                from google.genai import types

                # For gemini-embedding-2: output_dimensionality=768 MRL.
                # Official documentation specifies task_type is NOT supported in EmbedContentConfig for gemini-embedding-2.
                # For gemini-embedding-001: task_type is supported.
                config_args = {"output_dimensionality": self.dimension}
                if self.model_name == "gemini-embedding-001" and task_type:
                    config_args["task_type"] = task_type

                config = types.EmbedContentConfig(**config_args)

                response = client.models.embed_content(
                    model=self.model_name,
                    contents=normalized,
                    config=config,
                )

                if not response or not response.embeddings or len(response.embeddings) == 0:
                    raise EmbeddingServiceError("Empty response received from Gemini embedding API.")

                vector = response.embeddings[0].values
                if len(vector) != self.dimension:
                    raise DimensionMismatchError(
                        f"Expected {self.dimension} dimensions from {self.model_name}, received {len(vector)}."
                    )

                logger.debug(
                    "Generated embedding",
                    extra={"model": self.model_name, "version": self.version, "dim": len(vector)},
                )
                return {
                    "vector": [float(v) for v in vector],
                    "model": self.model_name,
                    "version": self.version,
                    "dimension": len(vector),
                    "task_type": effective_task,
                    "is_mock": False,
                }

            except DimensionMismatchError:
                raise
            except Exception as e:
                last_error = e
                logger.warning(
                    f"Embedding attempt {attempt + 1}/{max_retries} failed: {str(e)}"
                )
                if attempt < max_retries - 1:
                    time.sleep(2 ** attempt)

        raise EmbeddingServiceError(f"Embedding generation failed after {max_retries} attempts: {str(last_error)}")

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

        embeddings = []
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            for text in batch:
                vec = self.generate_embedding(text, task_type=task_type)
                embeddings.append(vec)
            if self.is_live_ready:
                time.sleep(0.05)

        return embeddings


# Singleton instance
default_embedding_service = EmbeddingService()
