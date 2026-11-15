import os
import logging
from typing import Dict, Any, List, Optional
from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels

from app.core.config import settings
from app.services.embedding_service import (
    APPROVED_EMBEDDING_MODEL,
    APPROVED_VECTOR_DIMENSION,
    EMBEDDING_VERSION,
    MockVectorIsolationViolation,
)

logger = logging.getLogger("nyaya.qdrant")

APPROVED_EMBEDDING_VERSION = EMBEDDING_VERSION
APPROVED_DISTANCE_METRIC = "Cosine"

COLLECTION_CONFIGS = {
    "legal_statute_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "description": "Public Central & State Acts statutory chunks",
        "payload_indexes": ["source_id", "act_name", "section_number", "act_short_code", "is_current", "validation_status"],
    },
    "legal_judgment_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "description": "Public Supreme Court & High Court reported judgment chunks",
        "payload_indexes": ["source_id", "court", "citation", "judgment_date"],
    },
    "case_document_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "description": "Confidential multi-tenant case filings (Strict isolation by owner_user_id, case_id)",
        "payload_indexes": ["owner_user_id", "case_id", "document_id"],
    },
}


class ModelMismatchError(Exception):
    """Raised when an attempt is made to mix vectors from different embedding models."""
    pass


class QdrantService:
    """
    Client service for Qdrant Vector Search Engine.
    Enforces collection schemas, payload indexing, Cosine metric, model versioning, and tenant isolation.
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
            self._client = QdrantClient(
                url=self.url,
                api_key=self.api_key if self.api_key and len(self.api_key.strip()) > 0 else None,
                timeout=2.0,
                check_compatibility=False,
            )
            return self._client
        except Exception as e:
            logger.error(f"Failed to connect to Qdrant at {self.url}: {str(e)}")
            raise

    def inspect_collection(self, collection_name: str) -> Dict[str, Any]:
        """
        Retrieves detailed vector and payload configuration of a Qdrant collection.
        Verifies dimension, distance metric, and model version compatibility.
        """
        if collection_name not in COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")

        expected = COLLECTION_CONFIGS[collection_name]

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            points = self._mock_storage.get(collection_name, [])
            return {
                "collectionName": collection_name,
                "exists": True,
                "pointsCount": len(points),
                "vectorDimension": expected["dimensions"],
                "distanceMetric": expected["distance"],
                "embeddingModel": expected["model"],
                "embeddingVersion": expected["version"],
                "isCompatible": True,
                "isMockMode": True,
            }

        # Fast socket connection check before invoking QdrantClient to prevent hanging on offline host
        import socket
        from urllib.parse import urlparse
        try:
            parsed = urlparse(self.url)
            host = parsed.hostname or "localhost"
            port = parsed.port or 6333
            with socket.create_connection((host, port), timeout=0.5):
                pass
        except (socket.timeout, ConnectionRefusedError, OSError):
            return {
                "collectionName": collection_name,
                "exists": False,
                "pointsCount": 0,
                "error": "Qdrant server unreachable",
                "isCompatible": False,
                "isMockMode": False,
            }

        try:
            client = self.get_client()
            existing = {c.name for c in client.get_collections().collections}
            if collection_name not in existing:
                return {
                    "collectionName": collection_name,
                    "exists": False,
                    "pointsCount": 0,
                    "isCompatible": False,
                    "isMockMode": False,
                }

            details = client.get_collection(collection_name)
            v_size = details.config.params.vectors.size
            v_dist = str(details.config.params.vectors.distance)

            is_dim_match = (v_size == expected["dimensions"])
            is_compat = is_dim_match and ("COSINE" in v_dist.upper())

            return {
                "collectionName": collection_name,
                "exists": True,
                "pointsCount": details.points_count,
                "vectorDimension": v_size,
                "distanceMetric": v_dist,
                "embeddingModel": expected["model"],
                "embeddingVersion": expected["version"],
                "isCompatible": is_compat,
                "isMockMode": False,
            }
        except Exception as e:
            return {
                "collectionName": collection_name,
                "exists": False,
                "pointsCount": 0,
                "error": str(e),
                "isCompatible": False,
                "isMockMode": False,
            }

    def get_migration_status(self) -> Dict[str, Any]:
        """Audits all 3 collections for vector dimension and model compatibility."""
        report = {}
        for col in COLLECTION_CONFIGS:
            report[col] = self.inspect_collection(col)
        return {
            "targetModel": APPROVED_EMBEDDING_MODEL,
            "targetDimension": APPROVED_VECTOR_DIMENSION,
            "targetVersion": APPROVED_EMBEDDING_VERSION,
            "collections": report,
            "allCompatible": all(r.get("isCompatible") for r in report.values() if r.get("exists")),
        }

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
                    "model": APPROVED_EMBEDDING_MODEL,
                    "version": APPROVED_EMBEDDING_VERSION,
                }
            return {
                "qdrantUrl": self.url,
                "qdrantReachable": True,
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "embeddingVersion": APPROVED_EMBEDDING_VERSION,
                "vectorDimensions": APPROVED_VECTOR_DIMENSION,
                "distanceMetric": APPROVED_DISTANCE_METRIC,
                "geminiApiKeyConfigured": is_gemini_configured,
                "collections": collections_info,
                "status": "ready (mock_mode)",
            }

        # Fast socket connection check before invoking QdrantClient to prevent hanging on offline host
        import socket
        from urllib.parse import urlparse
        try:
            parsed = urlparse(self.url)
            host = parsed.hostname or "localhost"
            port = parsed.port or 6333
            with socket.create_connection((host, port), timeout=0.5):
                pass
        except (socket.timeout, ConnectionRefusedError, OSError):
            return {
                "qdrantUrl": self.url,
                "qdrantReachable": False,
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "embeddingVersion": APPROVED_EMBEDDING_VERSION,
                "vectorDimensions": APPROVED_VECTOR_DIMENSION,
                "distanceMetric": APPROVED_DISTANCE_METRIC,
                "geminiApiKeyConfigured": is_gemini_configured,
                "collections": {col: {"exists": False, "points_count": 0} for col in COLLECTION_CONFIGS},
                "status": "boundary_locked_awaiting_prerequisites",
                "message": f"Qdrant at {self.url} is unreachable or uninitialized.",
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
                        "model": APPROVED_EMBEDDING_MODEL,
                        "version": APPROVED_EMBEDDING_VERSION,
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
                "embeddingVersion": APPROVED_EMBEDDING_VERSION,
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
            "embeddingVersion": APPROVED_EMBEDDING_VERSION,
            "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            "distanceMetric": APPROVED_DISTANCE_METRIC,
            "geminiApiKeyConfigured": is_gemini_configured,
            "collections": collections_info,
            "status": status_str,
        }

    def initialize_collections(self, force: bool = False) -> Dict[str, Any]:
        """
        Creates the 3 collections in Qdrant with 768 dimensions and Cosine metric.
        """
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            return {"status": "success", "mock_mode": True, "created": list(COLLECTION_CONFIGS.keys())}

        client = self.get_client()
        existing_cols = {c.name for c in client.get_collections().collections}
        created = []

        for col_name, cfg in COLLECTION_CONFIGS.items():
            if col_name in existing_cols:
                if force:
                    logger.warning(f"Recreating Qdrant collection: {col_name}")
                    client.delete_collection(col_name)
                else:
                    logger.info(f"Qdrant collection already exists: {col_name}")
                    continue

            client.create_collection(
                collection_name=col_name,
                vectors_config=qmodels.VectorParams(
                    size=cfg["dimensions"],
                    distance=qmodels.Distance.COSINE,
                ),
            )
            created.append(col_name)

            for field_name in cfg["payload_indexes"]:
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
        Enforces dimension (768), model metadata, and model consistency.
        Strictly rejects mock vectors in production mode.
        """
        if collection_name not in COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")

        if not points:
            return {"upserted": 0}

        # Validate points integrity and dimensions
        for pt in points:
            vec = pt.get("vector", [])
            if len(vec) != APPROVED_VECTOR_DIMENSION:
                raise ValueError(
                    f"Vector dimension mismatch: expected {APPROVED_VECTOR_DIMENSION}, got {len(vec)}."
                )
            payload = pt.setdefault("payload", {})
            payload_model = payload.get("embedding_model", APPROVED_EMBEDDING_MODEL)
            if payload_model != APPROVED_EMBEDDING_MODEL:
                raise ModelMismatchError(
                    f"Model mismatch: collection requires {APPROVED_EMBEDDING_MODEL}, but vector was generated by {payload_model}. Vectors from different models cannot be mixed."
                )

            # Strict Mock Vector Isolation: Reject mock vectors in live non-mock Qdrant service
            if not self.mock_mode and payload.get("is_mock"):
                raise MockVectorIsolationViolation(
                    "Attempted to upsert mock vector into production Qdrant collection."
                )

            payload["embedding_model"] = APPROVED_EMBEDDING_MODEL
            payload["embedding_version"] = APPROVED_EMBEDDING_VERSION
            payload["embedding_dimension"] = APPROVED_VECTOR_DIMENSION

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            storage = self._mock_storage[collection_name]
            existing_ids = {p["id"] for p in storage}
            upserted_count = 0
            for pt in points:
                if pt["id"] in existing_ids:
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

        if len(query_vector) != APPROVED_VECTOR_DIMENSION:
            raise ValueError(f"Query vector dimension must be {APPROVED_VECTOR_DIMENSION}")

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            storage = self._mock_storage[collection_name]
            results = []
            for item in storage:
                payload = item.get("payload", {})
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

    def get_collection_point_count(self, collection_name: str) -> int:
        """Returns the actual number of points in a collection."""
        if collection_name not in COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            return len(self._mock_storage.get(collection_name, []))
        # Fast socket connection check before invoking QdrantClient to prevent hanging on offline host
        import socket
        from urllib.parse import urlparse
        try:
            parsed = urlparse(self.url)
            host = parsed.hostname or "localhost"
            port = parsed.port or 6333
            with socket.create_connection((host, port), timeout=0.5):
                pass
        except (socket.timeout, ConnectionRefusedError, OSError):
            return 0

        try:
            client = self.get_client()
            return client.get_collection(collection_name).points_count
        except Exception:
            return 0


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
