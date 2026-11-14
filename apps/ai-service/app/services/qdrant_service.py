import os
import logging
from typing import Dict, Any, List, Optional
from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels

from app.core.config import settings

logger = logging.getLogger("nyaya.qdrant")

APPROVED_EMBEDDING_MODEL = "text-embedding-004"
APPROVED_VECTOR_DIMENSION = 768
APPROVED_DISTANCE_METRIC = "Cosine"

COLLECTION_CONFIGS = {
    "legal_statute_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "description": "Public Central & State Acts statutory chunks",
        "payload_indexes": ["source_id", "act_name", "section_number", "act_short_code", "is_current", "validation_status"],
    },
    "legal_judgment_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "description": "Public Supreme Court & High Court reported judgment chunks",
        "payload_indexes": ["source_id", "court", "citation", "judgment_date"],
    },
    "case_document_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "description": "Confidential multi-tenant case filings (Strict isolation by owner_user_id, case_id)",
        "payload_indexes": ["owner_user_id", "case_id", "document_id"],
    },
}


class QdrantService:
    """
    Client service for Qdrant Vector Search Engine.
    Enforces collection schemas, payload indexing, Cosine metric, and tenant isolation.
    """

    def __init__(
        self,
        url: Optional[str] = None,
        api_key: Optional[str] = None,
        mock_mode: bool = False,
    ):
        self.url = url or settings.QDRANT_URL
        self.api_key = api_key or settings.QDRANT_API_KEY
        self.mock_mode = mock_mode
        self._client: Optional[QdrantClient] = None
        self._mock_storage: Dict[str, List[Dict[str, Any]]] = {
            col: [] for col in COLLECTION_CONFIGS
        }

    def get_client(self) -> QdrantClient:
        if self._client is not None:
            return self._client
        try:
            self._client = QdrantClient(url=self.url, api_key=self.api_key, timeout=5.0)
            return self._client
        except Exception as e:
            logger.error(f"Failed to connect to Qdrant at {self.url}: {str(e)}")
            raise

    def check_health(self) -> Dict[str, Any]:
        """Probes Qdrant reachability and collection states."""
        is_gemini_configured = bool(settings.GEMINI_API_KEY and len(settings.GEMINI_API_KEY) > 10)
        reachable = False
        collections_info = {}

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            reachable = True
            for col in COLLECTION_CONFIGS:
                collections_info[col] = {
                    "exists": True,
                    "points_count": len(self._mock_storage.get(col, [])),
                    "vector_size": APPROVED_VECTOR_DIMENSION,
                }
            return {
                "qdrantUrl": self.url,
                "qdrantReachable": True,
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "vectorDimensions": APPROVED_VECTOR_DIMENSION,
                "distanceMetric": APPROVED_DISTANCE_METRIC,
                "geminiApiKeyConfigured": is_gemini_configured,
                "collections": collections_info,
                "status": "ready (mock_mode)",
            }

        try:
            client = self.get_client()
            existing_cols = client.get_collections().collections
            col_names = {c.name for c in existing_cols}
            reachable = True

            for col in COLLECTION_CONFIGS:
                if col in col_names:
                    details = client.get_collection(col)
                    collections_info[col] = {
                        "exists": True,
                        "points_count": details.points_count,
                        "vector_size": details.config.params.vectors.size,
                    }
                else:
                    collections_info[col] = {"exists": False, "points_count": 0}

            status_str = "operational" if all(c.get("exists") for c in collections_info.values()) else "partially_configured"

        except Exception as e:
            logger.debug(f"Qdrant probe failed: {e}")
            return {
                "qdrantUrl": self.url,
                "qdrantReachable": False,
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "vectorDimensions": APPROVED_VECTOR_DIMENSION,
                "distanceMetric": APPROVED_DISTANCE_METRIC,
                "geminiApiKeyConfigured": is_gemini_configured,
                "collections": {col: {"exists": False, "points_count": 0} for col in COLLECTION_CONFIGS},
                "status": "boundary_locked_awaiting_prerequisites",
                "message": f"Qdrant at {self.url} is unreachable or uninitialized.",
            }

        return {
            "qdrantUrl": self.url,
            "qdrantReachable": reachable,
            "embeddingModel": APPROVED_EMBEDDING_MODEL,
            "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            "distanceMetric": APPROVED_DISTANCE_METRIC,
            "geminiApiKeyConfigured": is_gemini_configured,
            "collections": collections_info,
            "status": status_str,
        }

    def initialize_collections(self, force: bool = False) -> Dict[str, Any]:
        """
        Initializes the 3 approved collections with 768 dimensions and Cosine metric.
        Sets up payload indexes for metadata filtering.
        """
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            return {"status": "success", "initialized": list(COLLECTION_CONFIGS.keys()), "mock_mode": True}

        client = self.get_client()
        existing = {c.name for c in client.get_collections().collections}
        created = []

        for col_name, cfg in COLLECTION_CONFIGS.items():
            if col_name in existing and not force:
                logger.info(f"Collection {col_name} already exists. Skipping initialization.")
                continue

            if col_name in existing and force:
                client.delete_collection(col_name)

            client.create_collection(
                collection_name=col_name,
                vectors_config=qmodels.VectorParams(
                    size=cfg["dimensions"],
                    distance=qmodels.Distance.COSINE,
                ),
            )
            created.append(col_name)

            # Create payload indexes
            for field_name in cfg.get("payload_indexes", []):
                try:
                    client.create_payload_index(
                        collection_name=col_name,
                        field_name=field_name,
                        field_schema=qmodels.PayloadSchemaType.KEYWORD,
                    )
                except Exception as e:
                    logger.warning(f"Could not create payload index {field_name} on {col_name}: {e}")

        return {"status": "success", "created": created}

    def upsert_points(
        self,
        collection_name: str,
        points: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Upserts vector points into a Qdrant collection.
        Points format: [{'id': str, 'vector': List[float], 'payload': Dict[str, Any]}]
        """
        if collection_name not in COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")

        if not points:
            return {"upserted": 0}

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            storage = self._mock_storage[collection_name]
            existing_ids = {p["id"] for p in storage}
            upserted_count = 0
            for pt in points:
                if pt["id"] in existing_ids:
                    # Replace
                    storage = [p for p in storage if p["id"] != pt["id"]]
                storage.append(pt)
                upserted_count += 1
            self._mock_storage[collection_name] = storage
            return {"upserted": upserted_count, "mock_mode": True}

        client = self.get_client()
        qpoints = [
            qmodels.PointStruct(
                id=pt["id"],
                vector=pt["vector"],
                payload=pt.get("payload", {}),
            )
            for pt in points
        ]

        res = client.upsert(
            collection_name=collection_name,
            points=qpoints,
            wait=True,
        )
        return {"status": res.status, "points_count": len(points)}

    def search(
        self,
        collection_name: str,
        query_vector: List[float],
        filter_dict: Optional[Dict[str, Any]] = None,
        limit: int = 5,
        score_threshold: float = 0.5,
    ) -> List[Dict[str, Any]]:
        """
        Executes semantic vector search against the specified collection with payload filtering.
        """
        if collection_name not in COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            storage = self._mock_storage[collection_name]
            results = []
            for item in storage:
                payload = item.get("payload", {})
                # Apply filter matching
                if filter_dict:
                    match = True
                    for k, v in filter_dict.items():
                        if payload.get(k) != v:
                            match = False
                            break
                    if not match:
                        continue

                # Compute cosine similarity
                v1 = item["vector"]
                v2 = query_vector
                dot = sum(a * b for a, b in zip(v1, v2))
                norm1 = sum(a * a for a in v1) ** 0.5 or 1.0
                norm2 = sum(b * b for b in v2) ** 0.5 or 1.0
                sim = dot / (norm1 * norm2)

                if sim >= score_threshold:
                    results.append({
                        "id": item["id"],
                        "score": round(float(sim), 4),
                        "payload": payload,
                    })

            results.sort(key=lambda x: x["score"], reverse=True)
            return results[:limit]

        client = self.get_client()

        # Build Qdrant filter
        qfilter = None
        if filter_dict:
            conditions = []
            for k, v in filter_dict.items():
                conditions.append(
                    qmodels.FieldCondition(key=k, match=qmodels.MatchValue(value=v))
                )
            if conditions:
                qfilter = qmodels.Filter(must=conditions)

        search_res = client.search(
            collection_name=collection_name,
            query_vector=query_vector,
            query_filter=qfilter,
            limit=limit,
            score_threshold=score_threshold,
        )

        return [
            {
                "id": hit.id,
                "score": round(float(hit.score), 4),
                "payload": hit.payload,
            }
            for hit in search_res
        ]

    def search_with_tenant_isolation(
        self,
        collection_name: str,
        query_vector: List[float],
        owner_user_id: str,
        case_id: str,
        limit: int = 5,
        score_threshold: float = 0.4,
    ) -> List[Dict[str, Any]]:
        """
        Enforces tenant isolation by injecting server-verified owner_user_id and case_id filters.
        """
        if not owner_user_id or not case_id:
            raise ValueError("Tenant isolation requires both owner_user_id and case_id.")

        filter_dict = {
            "owner_user_id": owner_user_id,
            "case_id": case_id,
        }
        return self.search(
            collection_name=collection_name,
            query_vector=query_vector,
            filter_dict=filter_dict,
            limit=limit,
            score_threshold=score_threshold,
        )


# Backward compatibility helpers
def check_qdrant_status() -> Dict[str, Any]:
    svc = QdrantService()
    return svc.check_health()


def ensure_qdrant_collections():
    svc = QdrantService()
    status = svc.check_health()
    if not status["geminiApiKeyConfigured"]:
        raise RuntimeError(
            "Vector ingestion blocked: GEMINI_API_KEY is not configured. "
            "Cannot vectorize legal chunks without approved embedding credentials."
        )
    if not status["qdrantReachable"]:
        raise RuntimeError(
            f"Vector ingestion blocked: Qdrant at {svc.url} is currently unreachable."
        )
    return svc.initialize_collections()


default_qdrant_service = QdrantService()
