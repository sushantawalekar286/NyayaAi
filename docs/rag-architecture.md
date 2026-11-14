# NyayaAI – Legal RAG Architecture & Citation Verification

> **STATUS: LOCKED & VERIFIED (Phase 6 Model Correction Baseline)**  
> **Module**: `apps/ai-service/app/services/rag_service.py`  
> **Generation Model**: `gemini-3.8-flash`  
> **Embedding Model**: `gemini-embedding-2` (768d MRL, Cosine)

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
    participant Gemini as Google Gemini API (3.8 Flash)

    User->>Gateway: POST /api/v1/chat/conversations/:id/messages
    Note over Gateway: Verify JWT Cookie & User Ownership
    Gateway->>Mongo: Persist User Message (sender: 'user')
    Gateway->>AI: POST /api/v1/internal/chat/generate (X-AI-Service-Secret)
    AI->>Qdrant: Precision Retrieval (768d gemini-embedding-2 / Lexical Fallback)
    Qdrant-->>AI: Top Grounded Statutory Chunks
    Note over AI: Assemble Grounded Context Prompt + Disclaimer
    AI->>Gemini: Generate Legal Synthesis (gemini-3.8-flash)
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

## 3. Citation Extraction & Provenance Protocol

Before returning generated responses, `CitationVerifier` executes six validation stages:
1. **Section Extraction**: Parses all Act and Section/Article references (e.g., "Section 103 BNS", "Article 21 COI").
2. **Fabrication Detection**: Matches extracted references against `retrieved_chunks`. If a cited provision was not in the retrieved context, it is flagged as `status: "FABRICATED_CITATION"` under `unsupportedClaims`.
3. **Substantive Claim Grounding**: Evaluates substantive term overlap between chunk text and generated answer. Chunks without substantive overlap are flagged as `PARTIALLY_SUPPORTED` or `UNSUPPORTED_CLAIM`.
4. **Source Gazette & Page Verification**: Verifies that `sourceFile` and valid `pageNumber` exist in official gazettes.
5. **BSA-to-IEA Pending Verification**: Any cross-mapping from Bharatiya Sakshya Adhiniyam (BSA 2023) to Indian Evidence Act (IEA 1872) is marked as `mappingStatus: "pending_verification"` because the canonical IEA 1872 PDF is not in the verified local corpus.
6. **Statutory Era Classification**: Explicitly distinguishes between:
   - `Current Legislation`: BNS, BNSS, BSA, COI, CPA.
   - `Repealed Legislation (Colonial Era)`: IPC, CrPC.
   - `Repealed Legislation (Pending Verification)`: IEA.

---

## 4. Retrieval Scoring & Multi-Provision Precision

The retrieval pipeline handles both single-statute and comparative legal inquiries (e.g., IPC 302 vs BNS 103):
- **Exact Section Matches**: Ranked at top priority with scores between `0.95` and `1.00` (`retrieval_type: "lexical_exact_section"`).
- **Compound Provision Pairs**: Extracts multiple Act and Section tuples to ensure comparative queries retrieve both relevant codes.
- **Keyword Fallback**: Capped at `0.70` (`retrieval_type: "lexical_keyword"`), preventing loose keyword matches from displacing exact statutory sections.
- **Dense Vector Scoring**: In live mode with active Qdrant points, hybrid formula $S = 0.65 \cdot S_{\text{dense}} + 0.35 \cdot S_{\text{sparse}} + \text{exact\_bonus}$ provides sub-second semantic retrieval.
