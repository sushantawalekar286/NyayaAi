# NyayaAI Project Overview

## Purpose
NyayaAI is an Indian legal intelligence platform for citizens, law students, lawyers, and administrators. It combines authenticated case management, legal document processing, statutory/research retrieval, legal chat, voice interaction, and simulated moot-court practice.

## Target users
- Citizens seeking legal-information assistance.
- Law students practicing legal research and advocacy.
- Lawyers managing cases, documents, evidence, issues, timelines, and precedents.
- Administrators managing users and legal-corpus synchronization.

## Implemented product areas
- Authentication, refresh-token sessions, RBAC, profile, and admin account management.
- Case CRUD, collaboration, evidence, timeline, parties, issues, documents, and case precedent links.
- Case intelligence reports for parties, issues, chronology, contradictions, statutory mapping, evidence, and case summaries.
- Phase 8 document intelligence: upload, extraction, classification, OCR status, summaries, FIR analysis, legal-notice analysis, contract analysis, document chat/RAG, and comparisons.
- Legal source/provision/judgment APIs, semantic judgment search, precedent discovery, and research synthesis.
- Situation-based legal research with structured fact provenance, source-matched prosecution/defence analysis, and temporal-code starting points; live generation and primary-source verification remain **NOT VERIFIED**.
- Conversation management, SSE-capable chat generation, voice session REST APIs, WebSocket voice streaming, VAD, STT/TTS abstractions, and barge-in events.
- An educational virtual-courtroom UI.

## Technology stack
- Frontend: React 18, Vite 6, JavaScript ESModules, Tailwind CSS 4, React Router 6, Axios, Lucide React.
- Gateway: Node.js 20+, Express 4, Mongoose 8, MongoDB `nyaya_ai`, JWT/cookies, private local storage service.
- AI: Python 3.10+, FastAPI, Pydantic 2, Google `google-genai`, Qdrant client, NumPy, OCR/PDF libraries.
- Vector/search: Qdrant collections for statutes, judgments, and private case documents.
- External providers: Google Gemini for generation/embeddings/STT; Qdrant for vectors; SMTP optional; local/private storage currently simulated.

## Repository state
The repository contains substantial implementation through Phases 8–11 and a UI-only Phase 12 area. Status is mixed: many routes/services/tests exist, but live provider reachability and some integrations remain `NOT VERIFIED`. The root README is stale and still describes the project as Phase 1 even though later modules are present.

## Current status
See [FEATURE_STATUS](FEATURE_STATUS.md) for phase-by-phase classification and [KNOWN_ISSUES](KNOWN_ISSUES.md) for verified and suspected gaps.
