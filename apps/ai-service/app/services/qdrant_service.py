import os
import logging
import socket
from typing import Dict, Any, List, Optional
from urllib.parse import urlparse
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
        "payload_indexes": [
            "source_id",
            "court",
            "citation",
            "judgment_date",
            "source_dataset",
            "language",
            "internal_document_id",
            "pdf_sha256",
        ],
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

DUAL_CORPUS_PAYLOAD_INDEXES = [
    "corpus_id",
    "license_status",
    "source_dataset",
    "commercial_use_allowed",
    "redistribution_allowed",
    "internal_document_id",
    "pdf_sha256",
    "verification_status",
]

OPTIONAL_KB_COLLECTION_CONFIGS = {
    "indic_legal_qa_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "description": "IndicLegalQA secondary question-answer reference chunks (non-authoritative)",
        "payload_indexes": [
            "source_dataset",
            "dataset_variant",
            "case_name",
            "judgment_date",
            "source_license",
            "verification_status",
        ],
    },
    "academic_legal_statute_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "corpus_id": "ACADEMIC_NON_COMMERCIAL",
        "description": "Academic/non-commercial & review-pending statutory provisions",
        "payload_indexes": [
            *DUAL_CORPUS_PAYLOAD_INDEXES,
            "source_id",
            "act_name",
            "section_number",
            "act_short_code",
            "is_current",
        ],
    },
    "commercial_legal_statute_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "corpus_id": "COMMERCIAL_ELIGIBLE",
        "description": "Verified commercially eligible statutory provisions",
        "payload_indexes": [
            *DUAL_CORPUS_PAYLOAD_INDEXES,
            "source_id",
            "act_name",
            "section_number",
            "act_short_code",
            "is_current",
        ],
    },
    "academic_legal_judgment_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "corpus_id": "ACADEMIC_NON_COMMERCIAL",
        "description": "Academic/non-commercial Supreme Court & judicial precedent chunks",
        "payload_indexes": [
            *DUAL_CORPUS_PAYLOAD_INDEXES,
            "court",
            "citation",
            "judgment_date",
            "language",
            "ocr_status",
            "extraction_method",
        ],
    },
    "commercial_legal_judgment_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "corpus_id": "COMMERCIAL_ELIGIBLE",
        "description": "Strictly verified commercially eligible judgment chunks (empty until cleared)",
        "payload_indexes": [
            *DUAL_CORPUS_PAYLOAD_INDEXES,
            "court",
            "citation",
            "judgment_date",
            "language",
            "ocr_status",
            "extraction_method",
        ],
    },
    "academic_legal_qa_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "corpus_id": "ACADEMIC_NON_COMMERCIAL",
        "description": "Academic secondary QA reference chunks (IndicLegalQA CC BY 4.0, non-primary)",
        "payload_indexes": [
            *DUAL_CORPUS_PAYLOAD_INDEXES,
            "dataset_variant",
            "case_name",
            "judgment_date",
            "source_license",
        ],
    },
    "commercial_legal_qa_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "version": APPROVED_EMBEDDING_VERSION,
        "corpus_id": "COMMERCIAL_ELIGIBLE",
        "description": "Strictly verified commercially eligible secondary QA chunks (empty until cleared)",
        "payload_indexes": [
            *DUAL_CORPUS_PAYLOAD_INDEXES,
            "dataset_variant",
            "case_name",
            "judgment_date",
            "source_license",
        ],
    },
}

ALL_COLLECTION_CONFIGS = {
    **COLLECTION_CONFIGS,
    **OPTIONAL_KB_COLLECTION_CONFIGS,
}


def _connection_target(url: str) -> tuple[str, int]:
    parsed = urlparse(url)
    default_port = 443 if parsed.scheme.lower() == "https" else 6333
    return parsed.hostname or "localhost", parsed.port or default_port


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
            col: [] for col in ALL_COLLECTION_CONFIGS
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
        if collection_name not in ALL_COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")

        expected = ALL_COLLECTION_CONFIGS[collection_name]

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
        try:
            host, port = _connection_target(self.url)
            with socket.create_connection((host, port), timeout=0.5):
                pass
        except (socket.timeout, ConnectionRefusedError, OSError):
            return {
                "collectionName": collection_name,
                "exists": None,
                "pointsCount": None,
                "status": "service_unavailable",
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
                    "pointsCount": None,
                    "status": "collection_missing",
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
                "status": "compatible" if is_compat else "vector_dimension_or_distance_mismatch",
                "isMockMode": False,
            }
        except Exception as e:
            status_code = getattr(e, "status_code", None) or getattr(e, "code", None)
            if status_code is None:
                status_code = getattr(getattr(e, "response", None), "status_code", None)
            failure_status = (
                "authentication_failed"
                if str(status_code) in ("401", "403")
                else "service_unavailable"
            )
            return {
                "collectionName": collection_name,
                "exists": None,
                "pointsCount": None,
                "status": failure_status,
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
            "allCompatible": all(
                r.get("exists") is True and r.get("isCompatible") is True
                for r in report.values()
            ),
            "modelProvenanceVerified": False,
        }

    def check_health(self) -> Dict[str, Any]:
        """Inspects Qdrant collections without creating or changing any data."""
        from app.services.nvidia import NvidiaClient
        is_nvidia_configured = NvidiaClient().is_configured
        base_status = {
            "qdrantUrl": self.url,
            "embeddingProvider": "nvidia-nim",
            "embeddingModel": APPROVED_EMBEDDING_MODEL,
            "embeddingVersion": APPROVED_EMBEDDING_VERSION,
            "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            "distanceMetric": APPROVED_DISTANCE_METRIC,
            "nvidiaApiKeyConfigured": is_nvidia_configured,
            "embeddingProviderStatus": "configured_not_probed" if is_nvidia_configured else "unavailable_missing_credentials",
            "embeddingModelProvenanceStatus": "not_stored_in_collection_configuration",
            "modelProvenanceVerified": False,
        }

        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            collections_info = {
                col: {
                    "exists": True,
                    "points_count": len(self._mock_storage.get(col, [])),
                    "vector_size": APPROVED_VECTOR_DIMENSION,
                    "distance_metric": APPROVED_DISTANCE_METRIC,
                    "model": APPROVED_EMBEDDING_MODEL,
                    "version": APPROVED_EMBEDDING_VERSION,
                    "status": "mock_only",
                }
                for col in COLLECTION_CONFIGS
            }
            return {
                **base_status,
                "qdrantReachable": True,
                "collections": collections_info,
                "status": "mock_only",
                "semanticSearchStatus": "not_available_mock_vectors",
            }

        # Distinguish an unavailable endpoint before making the Qdrant API request.
        try:
            host, port = _connection_target(self.url)
            with socket.create_connection((host, port), timeout=0.5):
                pass
        except (socket.timeout, ConnectionRefusedError, OSError) as exc:
            return {
                **base_status,
                "qdrantReachable": False,
                "collections": {
                    col: {"exists": None, "points_count": None, "status": "not_inspected"}
                    for col in COLLECTION_CONFIGS
                },
                "status": "service_unavailable",
                "semanticSearchStatus": "service_unavailable",
                "message": f"Qdrant API endpoint is unreachable ({type(exc).__name__}).",
            }

        try:
            client = self.get_client()
            col_names = {c.name for c in client.get_collections().collections}
            collections_info = {}
            provenance_checks = []

            for col in COLLECTION_CONFIGS:
                if col in col_names:
                    details = client.get_collection(col)
                    vector_config = details.config.params.vectors
                    vector_size = getattr(vector_config, "size", None)
                    vector_distance = str(getattr(vector_config, "distance", ""))
                    compatible = (
                        vector_size == APPROVED_VECTOR_DIMENSION
                        and "COSINE" in vector_distance.upper()
                    )
                    points_count = details.points_count
                    col_provenance_verified = False
                    if points_count and points_count > 0 and compatible:
                        try:
                            sample_pts, _ = client.scroll(
                                collection_name=col,
                                limit=1,
                                with_payload=True,
                                with_vectors=False,
                            )
                            if sample_pts:
                                sp = sample_pts[0].payload or {}
                                col_provenance_verified = (
                                    sp.get("embedding_model") == APPROVED_EMBEDDING_MODEL
                                    and sp.get("embedding_version") == APPROVED_EMBEDDING_VERSION
                                    and sp.get("embedding_dimension") == APPROVED_VECTOR_DIMENSION
                                )
                        except Exception:
                            col_provenance_verified = False
                    if points_count and points_count > 0:
                        provenance_checks.append(col_provenance_verified)
                    collections_info[col] = {
                        "exists": True,
                        "points_count": points_count,
                        "vector_size": vector_size,
                        "distance_metric": vector_distance,
                        "model": APPROVED_EMBEDDING_MODEL,
                        "version": APPROVED_EMBEDDING_VERSION,
                        "model_provenance": (
                            "verified_from_stored_point_payload"
                            if col_provenance_verified
                            else "not_stored_in_collection_configuration"
                        ),
                        "compatible": compatible,
                        "status": (
                            "vector_dimension_mismatch"
                            if vector_size != APPROVED_VECTOR_DIMENSION
                            else "distance_metric_mismatch"
                            if "COSINE" not in vector_distance.upper()
                            else "collection_uninitialized"
                            if points_count == 0
                            else "compatible"
                        ),
                    }
                else:
                    collections_info[col] = {
                        "exists": False,
                        "points_count": None,
                        "compatible": False,
                        "status": "collection_missing",
                    }

            if provenance_checks and all(provenance_checks):
                base_status["modelProvenanceVerified"] = True
                base_status["embeddingModelProvenanceStatus"] = "verified_from_stored_point_payload"

            statute = collections_info["legal_statute_chunks"]
            if not is_nvidia_configured:
                status_str = "embedding_provider_unavailable"
                semantic_status = "embedding_provider_unavailable"
            elif not statute["exists"]:
                status_str = "collection_missing"
                semantic_status = "collection_missing"
            elif not statute.get("compatible"):
                status_str = statute.get("status", "collection_incompatible")
                semantic_status = status_str
            elif not statute.get("points_count"):
                status_str = "collection_uninitialized"
                semantic_status = "collection_uninitialized"
            elif not base_status["modelProvenanceVerified"]:
                status_str = "embedding_model_provenance_unverified"
                semantic_status = "embedding_model_provenance_unverified"
            else:
                status_str = "ready_for_semantic_search"
                semantic_status = "not_verified_provider_probe_required"

        except Exception as e:
            status_code = getattr(e, "status_code", None) or getattr(e, "code", None)
            if status_code is None:
                status_code = getattr(getattr(e, "response", None), "status_code", None)
            auth_failed = str(status_code) in ("401", "403")
            failure_status = "authentication_failed" if auth_failed else "service_unavailable"
            logger.info("Qdrant health probe failed", extra={"status": failure_status, "error_type": type(e).__name__})
            return {
                **base_status,
                "qdrantReachable": status_code is not None,
                "collections": {
                    col: {"exists": None, "points_count": None, "status": "not_inspected"}
                    for col in COLLECTION_CONFIGS
                },
                "status": failure_status,
                "semanticSearchStatus": failure_status,
                "message": "Qdrant authentication failed." if auth_failed else "Qdrant API health inspection failed.",
            }

        return {
            **base_status,
            "qdrantReachable": True,
            "collections": collections_info,
            "status": status_str,
            "semanticSearchStatus": semantic_status,
        }

    def initialize_collections(self, force: bool = False) -> Dict[str, Any]:
        """
        Creates only missing collections; existing collections are never recreated.
        """
        if force:
            raise ValueError(
                "Destructive collection recreation is disabled. Use a reviewed migration plan."
            )
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            return {"status": "success", "mock_mode": True, "created": list(COLLECTION_CONFIGS.keys())}

        client = self.get_client()
        existing_cols = {c.name for c in client.get_collections().collections}
        incompatible_existing = []
        for col_name in existing_cols.intersection(COLLECTION_CONFIGS):
            details = client.get_collection(col_name)
            vector_config = details.config.params.vectors
            vector_size = getattr(vector_config, "size", None)
            vector_distance = str(getattr(vector_config, "distance", ""))
            cfg = COLLECTION_CONFIGS[col_name]
            if vector_size != cfg["dimensions"] or "COSINE" not in vector_distance.upper():
                incompatible_existing.append(
                    {
                        "collection": col_name,
                        "existing_dimension": vector_size,
                        "existing_distance": vector_distance,
                        "required_dimension": cfg["dimensions"],
                        "required_distance": cfg["distance"],
                    }
                )
        if incompatible_existing:
            raise ModelMismatchError(
                f"Existing collections are incompatible; no collection was changed: {incompatible_existing}"
            )
        created = []

        for col_name, cfg in COLLECTION_CONFIGS.items():
            if col_name in existing_cols:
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

    def ensure_collection(self, collection_name: str) -> Dict[str, Any]:
        """Non-destructively creates a single authorized collection and payload indexes if missing."""
        if collection_name not in ALL_COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")
        cfg = ALL_COLLECTION_CONFIGS[collection_name]
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            self._mock_storage.setdefault(collection_name, [])
            return {"status": "success", "collection": collection_name, "created": False, "mock_mode": True}

        client = self.get_client()
        existing_cols = {c.name for c in client.get_collections().collections}
        created = False
        if collection_name not in existing_cols:
            client.create_collection(
                collection_name=collection_name,
                vectors_config=qmodels.VectorParams(
                    size=cfg["dimensions"],
                    distance=qmodels.Distance.COSINE,
                ),
            )
            created = True
        else:
            details = client.get_collection(collection_name)
            vector_config = details.config.params.vectors
            vector_size = getattr(vector_config, "size", None)
            vector_distance = str(getattr(vector_config, "distance", ""))
            if vector_size != cfg["dimensions"] or "COSINE" not in vector_distance.upper():
                raise ModelMismatchError(
                    f"Existing collection {collection_name} is incompatible ({vector_size}, {vector_distance}); not modified."
                )

        for field_name in cfg["payload_indexes"]:
            try:
                client.create_payload_index(
                    collection_name=collection_name,
                    field_name=field_name,
                    field_schema=qmodels.PayloadSchemaType.KEYWORD,
                )
            except Exception:
                pass
        return {"status": "success", "collection": collection_name, "created": created}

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
        if collection_name not in ALL_COLLECTION_CONFIGS:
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
        if collection_name not in ALL_COLLECTION_CONFIGS:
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

        search_res = client.query_points(
            collection_name=collection_name,
            query=query_vector,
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
            for hit in search_res.points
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
        if collection_name not in ALL_COLLECTION_CONFIGS:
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

    def scroll_points(
        self,
        collection_name: str,
        *,
        limit: int = 250,
        offset: Any = None,
        with_vectors: bool = False,
        with_payload: bool = True,
    ) -> tuple[List[Dict[str, Any]], Any]:
        """Non-destructively scrolls points from a collection in both live and mock modes."""
        if collection_name not in ALL_COLLECTION_CONFIGS:
            raise ValueError(f"Unauthorized collection: {collection_name}")
        if self.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            items = self._mock_storage.get(collection_name, [])
            start = int(offset or 0)
            batch = items[start : start + limit]
            next_off = start + limit if (start + limit) < len(items) else None
            out = [
                {
                    "id": p.get("id"),
                    "payload": dict(p.get("payload") or {}) if with_payload else {},
                    "vector": list(p.get("vector") or []) if with_vectors else None,
                }
                for p in batch
            ]
            return out, next_off

        client = self.get_client()
        pts, next_off = client.scroll(
            collection_name=collection_name,
            limit=limit,
            offset=offset,
            with_payload=with_payload,
            with_vectors=with_vectors,
        )
        out = [
            {
                "id": pt.id,
                "payload": dict(pt.payload or {}) if with_payload else {},
                "vector": list(pt.vector) if (with_vectors and pt.vector is not None) else None,
            }
            for pt in pts
        ]
        return out, next_off

    def get_all_point_ids(self, collection_name: str) -> set[str]:
        """Collects existing point IDs cleanly (used for idempotent resume/backfill)."""
        info = self.inspect_collection(collection_name)
        if not info.get("exists"):
            return set()
        seen: set[str] = set()
        offset: Any = None
        while True:
            batch, offset = self.scroll_points(
                collection_name,
                limit=1000,
                offset=offset,
                with_vectors=False,
                with_payload=False,
            )
            for item in batch:
                seen.add(str(item["id"]))
            if offset is None:
                break
        return seen

    def inspect_dual_corpus_collections(self) -> Dict[str, Any]:
        """Returns health/count inspection for all academic and commercial isolated collections."""
        from app.core.legal_corpus import CORPUS_COLLECTIONS
        report: Dict[str, Any] = {}
        for corpus_id, domains in CORPUS_COLLECTIONS.items():
            report[corpus_id] = {
                domain: self.inspect_collection(col_name)
                for domain, col_name in domains.items()
            }
        return report


# Backward compatibility helpers
def check_qdrant_status() -> Dict[str, Any]:
    svc = QdrantService()
    return svc.check_health()


def ensure_qdrant_collections():
    svc = QdrantService()
    status = svc.check_health()
    if not status["nvidiaApiKeyConfigured"]:
        raise RuntimeError(
            "Vector ingestion blocked: NVIDIA_API_KEY is not configured. "
            "Cannot vectorize legal chunks without approved embedding credentials."
        )
    if not status["qdrantReachable"]:
        raise RuntimeError(
            f"Vector ingestion blocked: Qdrant at {svc.url} is currently unreachable."
        )
    return svc.initialize_collections()


default_qdrant_service = QdrantService()
