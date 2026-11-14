# NyayaAI – Legal RAG Architecture & Citation Verification

> **STATUS: LOCKED & VERIFIED (Phase 6 Baseline)**  
> **Module**: `apps/ai-service/app/services/rag_service.py`

---

## 1. System Topology & Flow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as React 18 Browser Client
    participant Gateway as Node.js Express Gateway (:5000)
    participant Mongo as MongoDB (nyaya_ai)
    participant AI as Python FastAPI Engine (:8000)
    participant Qdrant as Qdrant Vector Engine (:6333)
    participant Gemini as Google Gemini API (1.5 Flash)

    User->>Gateway: POST /api/v1/chat/conversations/:id/messages
    Note over Gateway: Verify JWT Cookie & User Ownership
    Gateway->>Mongo: Persist User Message (sender: 'user')
    Gateway->>AI: POST /api/v1/internal/chat/generate (X-AI-Service-Secret)
    AI->>Qdrant: Hybrid Search (768d text-embedding-004 + Payload Filters)
    Qdrant-->>AI: Top Grounded Statutory Chunks
    Note over AI: Assemble Grounded Context Prompt + Disclaimer
    AI->>Gemini: Generate Legal Synthesis
    Gemini-->>AI: Structured Legal Text
    Note over AI: Validate Citations against Retrieved Chunks
    AI-->>Gateway: { content, keyPoints, relevantSections, sourcesUsed, disclaimer }
    Gateway->>Mongo: Persist Assistant Message (with verified citations)
    Gateway-->>User: 201 Created Response
```

---

## 2. Strict Legal Grounding System Prompt

To prevent legal hallucination and ensure absolute adherence to Indian statutory codes:

- **Fidelity Mandate**: LLM instructions strictly state: *"Answer the query based SOLELY on the retrieved statutory provisions, case precedents, and procedural rules provided in the context below. Do NOT invent, extrapolate, or hallucinate legal sections, amendments, penalties, or case judgments."*
- **Uncertainty Fallback**: If retrieved chunks do not contain sufficient provisions, the engine explicitly outputs:  
  `"The available statutory corpus does not contain sufficient provisions to answer this inquiry with complete certainty."`
- **Statutory Disclaimers**: Every response includes:  
  `"NyayaAI provides legal intelligence and research assistance, not formal legal counsel."`

---

## 3. Citation Extraction & Verification Protocol

Before returning generated responses:
1. Every Act and Section mentioned in the response is matched against `retrieved_chunks`.
2. Verified provisions receive `isVerified: true` and are stamped with:
   - `actShortCode` (e.g., `BNS`, `BNSS`, `COI`)
   - `sectionNumber`
   - `pageNumber` in the official gazette PDF
   - `sourceFile` relative path
   - `relevanceScore`
3. Unverified or hallucinated sections are discarded from the structured `sourcesUsed` array.
