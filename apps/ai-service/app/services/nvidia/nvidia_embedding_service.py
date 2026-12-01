import logging
from typing import Any, Dict, List, Optional

from app.services.nvidia.nvidia_client import NvidiaClient, default_nvidia_client
from app.services.nvidia.nvidia_error_handler import NvidiaBadRequestError
from app.services.nvidia.nvidia_response_parser import extract_embeddings_from_response

logger = logging.getLogger("nyaya.nvidia.embeddings")


class NvidiaEmbeddingService:
    """
    Centralized embedding service interfacing NVIDIA Nemotron Embed (nvidia/nemotron-3.5-embed-1b).
    Supports asymmetric retrieval via input_type='query' vs input_type='passage',
    batching, finite/dimension validation, and explicit provenance metadata.
    """

    def __init__(self, client: Optional[NvidiaClient] = None):
        self.client = client or default_nvidia_client

    @property
    def is_live_ready(self) -> bool:
        return self.client.is_configured

    @property
    def model_name(self) -> str:
        return self.client.config.embedding_model

    @property
    def dimension(self) -> int:
        return self.client.config.embedding_dimension

    @staticmethod
    def map_task_to_input_type(task_type: Optional[str]) -> str:
        if not task_type:
            return "passage"
        upper = task_type.upper()
        if "QUERY" in upper or "SEARCH" in upper:
            return "query"
        return "passage"

    def embed_batch(
        self,
        texts: List[str],
        input_type: str = "passage",
        dimension: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Generates genuine validated embeddings for a batch of texts."""
        if not texts:
            return {"vectors": [], "model": self.model_name, "dimension": dimension or self.dimension}

        target_dim = dimension or self.dimension
        normalized_input_type = "query" if input_type == "query" else "passage"

        payload: Dict[str, Any] = {
            "input": texts,
            "model": self.model_name,
            "input_type": normalized_input_type,
            "encoding_format": "float",
            "truncate": "END",
        }
        if target_dim != self.client.config.native_embedding_dimension:
            payload["dimensions"] = target_dim

        try:
            raw_response = self.client.post_json(self.client.config.embeddings_url, payload)
        except NvidiaBadRequestError:
            if "dimensions" in payload:
                payload.pop("dimensions", None)
                raw_response = self.client.post_json(self.client.config.embeddings_url, payload)
            else:
                raise

        vectors = extract_embeddings_from_response(
            raw_response,
            expected_count=len(texts),
            expected_dimension=target_dim,
        )

        return {
            "vectors": vectors,
            "model": raw_response.get("model") or self.model_name,
            "provider": "nvidia-nim",
            "inputType": normalized_input_type,
            "dimension": target_dim,
            "nativeDimension": self.client.config.native_embedding_dimension,
            "isGenuineVector": True,
        }


default_nvidia_embedding_service = NvidiaEmbeddingService()
