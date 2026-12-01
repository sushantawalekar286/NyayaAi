# NyayaAI Development Roadmap

## Completed foundations
- Three-service monorepo and frozen technology setup.
- Authentication, JWT/cookie sessions, RBAC, admin, and profile flows.
- Normalized MongoDB case/document/chat/voice models.
- Case workspace with members, evidence, timeline, parties, issues, documents, and precedents.
- Phase 8 document extraction/intelligence/analysis/RAG/comparison implementation.
- Phase 9 case intelligence orchestration and report persistence.
- Phase 10 judgment, precedent, and research assistant implementation.
- Phase 11 chat and voice session foundations and UI.

## Partially completed work
- Live storage integration: local filesystem works; S3/MinIO/R2 is not implemented in SDK terms.
- Gemini: integration code and fallbacks exist; live credentials/provider calls are not verified in this analysis.
- Qdrant: real and mock implementations exist; live collection deployment is not verified.
- Voice: UI and WebSocket/VAD/STT/TTS abstractions exist; server STT/TTS provider configuration and end-to-end WebSocket reliability need verification.
- Chat: persistence and streaming paths exist; live provider streaming and cancellation need end-to-end verification.
- Legal corpus: ingestion code and data directories exist, but corpus completeness and temporal verification remain to be confirmed.

## Remaining/next order
1. Establish verified local/external infrastructure: MongoDB, Qdrant, Gemini credentials, and test data.
2. Replace the simulated private-storage URLs with a real private S3-compatible provider and add integration tests.
3. Complete live chat, RAG, judgment, and document-provider verification and retain explicit live/fallback reporting.
4. Harden voice WebSocket session-token validation and verify STT/TTS with real providers.
5. Complete legal citation/corpus provenance and temporal amendment validation.
6. Replace the virtual-courtroom timer/static/simulated responses with explicit backend or AI orchestration if the feature is intended to become functional.
7. Improve end-to-end test coverage across browser, Node, FastAPI, MongoDB, Qdrant, and Gemini.

Dependencies: provider verification depends on credentials/services; virtual court depends on chat/case intelligence and a stable courtroom API design; storage integration depends on the selected provider and environment configuration.
