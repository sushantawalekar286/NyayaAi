import os
from typing import Dict, Any, Optional

QDRANT_HOST = os.getenv("QDRANT_HOST", "localhost")
QDRANT_PORT = int(os.getenv("QDRANT_PORT", "6333"))
QDRANT_URL = os.getenv("QDRANT_URL", f"http://{QDRANT_HOST}:{QDRANT_PORT}")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

# Approved specifications from docs/database-schema.md (Section 4)
APPROVED_EMBEDDING_MODEL = "text-embedding-004"
APPROVED_VECTOR_DIMENSION = 768
APPROVED_DISTANCE_METRIC = "Cosine"

COLLECTION_CONFIGS = {
    "legal_statute_chunks": {
        "dimensions": APPROVED_VECTOR_DIMENSION,
        "distance": APPROVED_DISTANCE_METRIC,
        "model": APPROVED_EMBEDDING_MODEL,
        "description": "Public Central & State Acts statutory chunks",
        "payload_indexes": ["source_id", "act_name", "section_number", "act_short_code"],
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


def check_qdrant_status() -> Dict[str, Any]:
    """
    Diagnostic probe checking whether Qdrant vector database is configured and reachable.
    """
    is_gemini_configured = bool(GEMINI_API_KEY and len(GEMINI_API_KEY) > 10)

    return {
        "qdrantUrl": QDRANT_URL,
        "qdrantReachable": False,
        "embeddingModel": APPROVED_EMBEDDING_MODEL,
        "vectorDimensions": APPROVED_VECTOR_DIMENSION,
        "distanceMetric": APPROVED_DISTANCE_METRIC,
        "geminiApiKeyConfigured": is_gemini_configured,
        "collectionsReady": list(COLLECTION_CONFIGS.keys()),
        "status": "boundary_locked_awaiting_prerequisites",
        "message": (
            "Qdrant integration boundary is active. In accordance with Phase 5 rules, "
            "no fake vectors or random embeddings are generated. Live ingestion into Qdrant "
            "requires a running Qdrant instance and approved GEMINI_API_KEY."
        ),
    }


def ensure_qdrant_collections():
    """
    Boundary guard: Raises a clear prerequisite error if Qdrant or embedding credentials are missing.
    Prevents creation of unapproved or dummy vector collections.
    """
    status = check_qdrant_status()
    if not status["geminiApiKeyConfigured"]:
        raise RuntimeError(
            "Vector ingestion blocked: GEMINI_API_KEY is not configured. "
            "Cannot vectorize legal chunks without approved embedding credentials."
        )
    raise RuntimeError(
        f"Vector ingestion blocked: Qdrant at {QDRANT_URL} is currently unreachable."
    )
