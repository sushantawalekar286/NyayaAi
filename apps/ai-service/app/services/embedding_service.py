import os
import re
import time
import logging
from typing import List, Dict, Any, Optional

from app.core.config import settings

logger = logging.getLogger("nyaya.embeddings")

APPROVED_EMBEDDING_MODEL = "text-embedding-004"
APPROVED_VECTOR_DIMENSION = 768


class EmbeddingServiceError(Exception):
    """Base exception for embedding generation failures."""
    pass


class MissingCredentialsError(EmbeddingServiceError):
    """Raised when GEMINI_API_KEY is not configured."""
    pass


class DimensionMismatchError(EmbeddingServiceError):
    """Raised when returned vector dimension does not match approved spec."""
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
    # Replace multiple whitespaces/newlines with single space
    cleaned = re.sub(r'\s+', ' ', text).strip()
    # Bound input length to protect model limits
    if len(cleaned) > 8000:
        cleaned = cleaned[:8000]
    return cleaned


class EmbeddingService:
    """
    Dedicated Embedding Service interfacing Google Gemini API via official google-genai SDK.
    Enforces text-embedding-004 and 768-dimensional vectors.
    Supports mock mode for automated unit testing without consuming API quota.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_name: str = APPROVED_EMBEDDING_MODEL,
        dimension: int = APPROVED_VECTOR_DIMENSION,
        mock_mode: bool = False,
    ):
        self.api_key = api_key or settings.GEMINI_API_KEY
        self.model_name = model_name
        self.dimension = dimension
        self.mock_mode = mock_mode
        self._client = None

    def _get_client(self):
        if self._client is not None:
            return self._client

        if not self.api_key:
            raise MissingCredentialsError(
                "GEMINI_API_KEY is not configured. Cannot initialize Google GenAI embedding client."
            )

        try:
            from google import genai
            self._client = genai.Client(api_key=self.api_key)
            return self._client
        except Exception as e:
            raise EmbeddingServiceError(f"Failed to initialize Google GenAI client: {str(e)}") from e

    def generate_embedding(
        self,
        text: str,
        task_type: str = "RETRIEVAL_DOCUMENT",
    ) -> List[float]:
        """
        Generates a 768-dimensional dense vector for the given legal text.
        Task types: 'RETRIEVAL_DOCUMENT' (for indexing) or 'RETRIEVAL_QUERY' (for search queries).
        """
        normalized = normalize_text_for_embedding(text)
        if not normalized:
            raise EmbeddingServiceError("Input text cannot be empty or solely whitespace.")

        if self.mock_mode or os.getenv("NYAYA_MOCK_EMBEDDINGS") == "1":
            # Generate deterministic mock embedding based on input hash
            import hashlib
            h = hashlib.sha256(normalized.encode('utf-8')).digest()
            # Construct a deterministic unit-length 768 vector
            raw_vals = [((h[i % len(h)] / 255.0) - 0.5) for i in range(self.dimension)]
            norm = sum(x * x for x in raw_vals) ** 0.5 or 1.0
            return [float(x / norm) for x in raw_vals]

        client = self._get_client()

        # Exponential backoff retry logic for transient network or rate limits
        max_retries = 3
        last_error = None
        for attempt in range(max_retries):
            try:
                from google.genai import types
                response = client.models.embed_content(
                    model=self.model_name,
                    contents=normalized,
                    config=types.EmbedContentConfig(task_type=task_type),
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
                    extra={"model": self.model_name, "chars": len(normalized), "dim": len(vector)},
                )
                return [float(v) for v in vector]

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

    def generate_batch_embeddings(
        self,
        texts: List[str],
        task_type: str = "RETRIEVAL_DOCUMENT",
        batch_size: int = 16,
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
            # Brief throttle to respect default RPM limits
            if not self.mock_mode and os.getenv("NYAYA_MOCK_EMBEDDINGS") != "1":
                time.sleep(0.05)

        return embeddings


# Singleton instance
default_embedding_service = EmbeddingService()
