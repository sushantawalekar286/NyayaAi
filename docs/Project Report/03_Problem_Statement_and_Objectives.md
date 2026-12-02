# Chapter 03 — Problem Statement and Objectives

## 3.1 Problem Statement

Modern legal practice and public legal empowerment in India confront five intersecting software and AI engineering problems:

1. **Generative Hallucination & False Statutory Citations**: Off-the-shelf Large Language Models frequently fabricate section numbers, invent Supreme Court case citations, and issue overconfident guilt determinations instead of separating user allegations from corroborated legal elements.
2. **Temporal Statutory Regime Confusion (Pre vs. Post July 2024)**: During India's transition from IPC/CrPC/IEA to BNS/BNSS/BSA, naive keyword or vector lookup conflates legacy penalties and procedural rules with new enactments without preserving effective dates or transition boundaries.
3. **Unstructured Scanned Legal Documents**: FIR copies, contracts, and legal notices frequently arrive as image-only or noisy scanned PDFs that standard text parsers drop silently, causing analytical blind spots unless OCR fallback and provenance metadata are built in.
4. **Security & Multi-Tenant Confidentiality Risks**: Passing client tokens directly to AI engines, storing multi-megabyte PDFs directly inside MongoDB documents, or letting browser parameters pick vector collections leaks privileged case material across tenants and compromises database scalability.
5. **Dataset Licensing Ambiguity (`CC BY-NC-SA 4.0` vs. Commercial Use)**: Academic NLP datasets (such as Kaggle's `48,294`-PDF Supreme Court archive under **CC BY-NC-SA 4.0**) provide valuable research coverage but legally forbid commercial SaaS monetization. Without physical and metadata separation at the vector-store level, a system built for academic research risks intellectual property contamination if transitioned toward commercial deployment.

## 3.2 Primary Project Objectives

To solve these problems systematically, Nyaya AI establishes the following verifiable objectives:

1. **Build a Locked Multi-Tier Gateway Architecture**: Route all public REST and WebSocket traffic strictly through Express (`/api/v1/*`), keeping Python FastAPI, Qdrant, model keys, and `AI_SERVICE_SECRET` strictly behind the server-to-server trust boundary.
2. **Ground Legal Answers with Substantive Citation Audit**: Embed legal texts into `2048`-dimensional Cosine Qdrant indices via `nvidia/nemotron-3.5-embed-1b`, rerank context via `nvidia/nemotron-3.5-rerank-8b`, generate via `nvidia/nemotron-3.5-bolt-e4b`, and verify claims with `CitationVerifier`.
3. **Enforce Deterministic Multi-Stage Situation Research**: Structure situation-based queries into validated Pydantic v2 schemas (`FactExtractionOutput`, `ProsecutionAnalysisOutput`, `DefenceAnalysisOutput`) with single-pass JSON schema repair and safe fallbacks rather than accepting malformed model output.
4. **Deliver Tenant-Isolated Document Intelligence & Case Briefs**: Persist files outside MongoDB (`storage.service.js`), extract text with OCR fallback (`pypdf`, `pypdfium2`, `rapidocr-onnxruntime`, `pytesseract`), analyze FIRs/notices/contracts/comparisons, and filter `case_document_chunks` strictly by server-verified `owner_user_id` and `case_id`.
5. **Provide Full-Duplex Low-Latency Voice Interaction**: Stream `16 kHz` microphone PCM frames to FastAPI over an authenticated Node.js WebSocket proxy and return streamed `24 kHz` PCM audio with barge-in interruption support.
6. **Operationalize Dual-Corpus Legal Isolation**: Separate `ACADEMIC_NON_COMMERCIAL` from `COMMERCIAL_ELIGIBLE` collections with `LicenseSafeguardError` fail-closed guards (`X-Legal-Corpus`) and checkpoint-resumable batch ingestion across `IndicLegalQA` and Supreme Court PDFs.
