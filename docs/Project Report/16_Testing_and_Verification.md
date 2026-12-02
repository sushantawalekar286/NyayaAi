# Chapter 16 — Testing and Verification

## 16.1 Automated Test Suite Inventory (`57` Test Files Verified in Repo)

Inspection of the codebase confirms comprehensive unit and integration test suites across both backend tiers:

### Node.js Backend Tests (`apps/server/tests/` — `25` `.test.js` Files via `node --test`)
- **Security, Auth & Boundaries**: `auth.test.js`, `cors.test.js`, `feature-permissions.test.js`, `private-resource-boundary.test.js`, `case-security-audit.test.js`, `document-security-audit.test.js`
- **Core Workflows**: `cases.test.js`, `case-models.test.js`, `case-precedent.test.js`, `case-intelligence.test.js`, `chat.test.js`, `legal.test.js`, `judgment.test.js`, `legal-research.test.js`
- **Document Forensics**: `document-upload.test.js`, `document-processing.test.js`, `document-intelligence.test.js`, `document-summary.test.js`, `document-fir-analysis.test.js`, `document-legal-notice-analysis.test.js`, `document-contract-analysis.test.js`, `document-comparison.test.js`, `document-chat-rag.test.js`
- **Voice Transport & STT**: `voice.test.js`, `voice_transcribe.test.js`

### Python AI Microservice Tests (`apps/ai-service/tests/` — `32` `.py` Files via `pytest`)
- **Service & Auth Guards**: `test_health_route.py`, `test_internal_auth.py`, `test_nvidia_provider.py`, `test_embedding_service.py`, `test_qdrant_service.py`
- **RAG, Judgments & Situation Research**: `test_chat_routes.py`, `test_rag_service.py`, `test_rag_regression.py`, `test_retrieval_service.py`, `test_live_rag.py`, `test_legal_pipeline.py`, `test_legal_research_engine.py`, `test_judgment_routes.py`, `test_judgment_ingestion.py`, `test_situation_research_routes.py`, `test_situation_research_service.py`
- **Document Extraction & Analyzers**: `test_document_extractor.py`, `test_document_intelligence.py`, `test_document_summary.py`, `test_fir_analysis.py`, `test_legal_notice_analysis.py`, `test_contract_analysis.py`, `test_document_comparison.py`, `test_document_rag.py`, `test_case_intelligence.py`
- **Dual-Corpus & KB Ingestion**: `test_dual_corpus_architecture.py`, `test_sc_kb_ingestion.py`
- **Voice AI**: `test_voice_service.py`, `test_voice_session_auth.py`, `test_voice_transcribe_api.py`, `test_voice_turns.py`, `test_local_stt.py`

## 16.2 Historical & Live Verification Evidence Recorded in `docs/`

| Verification Phase | Evidence Report | Documented Outcome |
|---|---|---|
| **P0.8–P0.11 Frontend/RAG Integration** | [NYAYAI_P0_11_BROWSER_E2E_REPORT.md](../NYAYAI_P0_11_BROWSER_E2E_REPORT.md) | Live chat, source attribution drawer, and responsive desktop/mobile browser renders verified with captured PNGs. |
| **P0.12–P0.14 Real-Time Voice E2E** | [NYAYAI_P0_14_VOICE_TO_VOICE_E2E_REPORT.md](../NYAYAI_P0_14_VOICE_TO_VOICE_E2E_REPORT.md) | Duplex WS proxy, local STT transcription, streamed PCM audio playback, and MongoDB voice session persistence verified. |
| **P0.17.6–P0.17.8 RBAC & Boundary Audit** | [NYAYAI_P0_17_8_LIVE_RBAC_VERIFICATION.md](../NYAYAI_P0_17_8_LIVE_RBAC_VERIFICATION.md) | Automated regression suite (`353 passed` across 22 backend suites reported in P0.17.7, `private-resource-boundary`: `7 passed`, `featureAccess`: `3 passed`) + unauthenticated `401` checks; live multi-role browser check marked **`PARTIAL`** (only one Lawyer account verified live; isolated Citizen, Law Student, and Admin accounts noted as pending live verification). |
| **Phase 20 Dual-Corpus Safeguards** | [phase-20-corpus-migration-report.md](../phase-20-corpus-migration-report.md) | `test_dual_corpus_architecture.py` verified physical isolation, `LicenseSafeguardError` blocking commercial leakage, and `INSUFFICIENT_COMMERCIAL_EVIDENCE` empty commercial fallback. |
| **Phase 21 SC Batch Checkpoint (`retry_failed`)** | `task-10401` Run Log (`2026-12-02`) | Processed `140` previously failed entries -> `135` newly indexed (`2,386` vectors upserted in `798.24s`), leaving only `5` transient network failures cleanly logged in `sc-kb-state.json`. |
