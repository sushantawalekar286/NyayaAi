# NyayaAI – Embedding Configuration & Vector Specifications

> **STATUS: LOCKED & VERIFIED (Phase 6 Baseline)**  
> **Service Owner**: Python FastAPI (`apps/ai-service`)  
> **Target Stores**: Qdrant Vector Search Engine (`apps/ai-service/app/services/qdrant_service.py`)

---

## 1. Approved Model Specification

All dense semantic vectors in NyayaAI are generated exclusively using Google's official legal/semantic embedding model:

| Parameter | Approved Value | Verification & Constraints |
|---|---|---|
| **Model Identifier** | `text-embedding-004` | Frozen in `apps/ai-service/app/core/config.py` |
| **Output Vector Dimensions** | `768` | Strictly validated before Qdrant ingestion |
| **Distance Metric** | `Cosine` | Configured across all 3 Qdrant collections |
| **Client SDK** | `google-genai` (v3.3.0+) | Official Google Generative AI Python SDK |
| **Task Types** | `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY` | Document storage vs. interactive query searches |

---

## 2. Text Normalization & Guardrails

Legal statutory and case text must undergo deterministic normalization prior to embedding generation:

```python
def normalize_text_for_embedding(text: str) -> str:
    # 1. Strip redundant consecutive whitespaces and carriage returns
    # 2. Preserve statutory symbols, subsection brackets e.g. (1)(a), punctuation
    # 3. Bound input length to protect model limits (max 8,000 characters ~ 2,000 tokens)
```

- **Empty Text Rejection**: Whitespace-only strings trigger `EmbeddingServiceError`.
- **Dimension Validation**: If the SDK returns a vector whose length differs from `768`, a `DimensionMismatchError` is raised immediately.
- **Exponential Backoff**: Up to 3 retries with jitter ($2^0, 2^1, 2^2$ seconds) for transient rate limits or quota backpressure.

---

## 3. Mock Embedding Mode (Zero Quota in Automated CI/CD)

To ensure that automated unit and integration tests consume **zero Gemini API quota** and can run 100% offline without network dependencies:

- Activated automatically when `GEMINI_API_KEY` is not present, or via `mock_mode=True`, or `NYAYA_MOCK_EMBEDDINGS=1`.
- Generates a deterministic unit-length 768-dimensional float vector derived from the SHA-256 hash digest of the normalized input text.
- Guaranteed reproducible cosine calculations across mock test runs.

---

## 4. Qdrant Collection Layout

Vector collections are initialized with the following immutable properties:

```json
{
  "legal_statute_chunks": {
    "dimensions": 768,
    "distance": "Cosine",
    "model": "text-embedding-004",
    "payload_indexes": ["act_short_code", "section_number", "chunk_id", "source_id"]
  },
  "legal_judgment_chunks": {
    "dimensions": 768,
    "distance": "Cosine",
    "model": "text-embedding-004",
    "payload_indexes": ["court", "year", "judgment_id", "bench"]
  },
  "case_document_chunks": {
    "dimensions": 768,
    "distance": "Cosine",
    "model": "text-embedding-004",
    "payload_indexes": ["owner_user_id", "case_id", "document_id"]
  }
}
```
