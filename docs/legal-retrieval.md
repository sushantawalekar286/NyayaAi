# NyayaAI – Hybrid Legal Retrieval Engine Specifications

> **STATUS: LOCKED & VERIFIED (Phase 6 Baseline)**  
> **Module**: `apps/ai-service/app/services/retrieval_service.py`

---

## 1. Overview & Architectural Principles

Legal queries in India require both **conceptual semantic understanding** (e.g., *"What are my remedies for unfair consumer trade practices?"*) and **exact statutory precision** (e.g., *"Section 103 BNS"*, *"Article 21"*).

NyayaAI implements a **Hybrid Retrieval Engine** combining:
1. **Dense Vector Search**: Semantic cosine similarity in 768-dimensional space via Qdrant.
2. **Sparse Lexical / Section Matching**: Exact parsing of statutory codes, section numbers, and token overlap.
3. **Local Corpus Fallback**: Direct matching against the 3,657 pre-extracted chunks when Qdrant is initializing or in offline testing.
4. **Strict Multi-Tenant Isolation**: Server-controlled payload filtering for private case documents.

---

## 2. Query Entity Parsing Pipeline

Before vector scoring, the user inquiry is parsed by `extract_legal_entities`:

```python
{
  "act_short_code": "BNS",          # Detected via canonical aliases (BNS, BNSS, BSA, IPC, CRPC, COI, CPA)
  "section_number": "103",          # Regex patterns: Section X, Sec. X, Article Y, Art. Y, or reverse: 103 BNS
  "keywords": ["murder", "penalty"] # Tokenized inquiry stripped of common English/legal stopwords
}
```

---

## 3. Scoring & Re-ranking Formula

Candidates from Qdrant and local corpus are scored using a linear combination:

$$S_{\text{hybrid}} = \alpha \cdot S_{\text{dense}} + (1 - \alpha) \cdot S_{\text{sparse}}$$

Where:
- $\alpha = 0.65$ (Dense semantic weight)
- $S_{\text{dense}} \in [0, 1]$: Cosine similarity between query vector and chunk vector.
- $S_{\text{sparse}} \in [0, 1]$: Lexical token match ratio across chunk text and heading.
- **Exact Section Boost**: If the user inquiry explicitly references a section number and Act that matches the chunk, an exact match bonus ($+0.25$) is applied, ensuring canonical provisions rank #1.

---

## 4. Multi-Tenant Case Document Isolation

When searching confidential user case files (`case_document_chunks`), tenant isolation is enforced strictly on the server:

```python
filter_dict = {
    "owner_user_id": verified_user_id,
    "case_id": verified_case_id
}
```

- Browser clients **cannot** specify or override tenant filters.
- Queries across tenants return zero documents ($0$ hit leakage), validated in automated tests.
