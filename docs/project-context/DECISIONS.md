# NyayaAI Architectural Decisions

## Locked stack
The repository follows a frozen React/Node/FastAPI/MongoDB/Qdrant stack. This decision is recorded in `AGENTS.md` and is treated as permanent unless explicitly changed and documented.

## Node.js public gateway
Node owns browser-facing APIs, auth, RBAC, MongoDB, authorization, private storage metadata, and AI orchestration. This is observed in route/controller/service structure and is consistent with architecture documents.

## FastAPI internal worker
FastAPI owns Gemini, embeddings, RAG, document intelligence, ingestion, and voice AI. It exposes internal headers and endpoints rather than acting as a browser-facing public backend.

## Normalized MongoDB data
Cases, documents, messages, parties, evidence, timelines, and precedent records are separate collections with references rather than embedded unbounded arrays. This follows the existing architecture and prevents large aggregate documents.

## Private storage
Large binaries are intentionally kept outside MongoDB. The current implementation uses a private local directory and storage-key abstraction. The S3-compatible provider names in documentation are architectural targets; current code is not a live cloud-object-storage implementation.

## AI grounding and fallbacks
Gemini generation is supplemented with retrieval verification and deterministic/partial fallbacks. The repository records generation mode and live-success fields to distinguish genuine provider output from fallback content.

## Temporal legal rigor
The source corpus and citation verifier distinguish colonial-era codes and replacement Indian codes and flag BSA/IEA mappings as pending verification. These are inferred and confirmed implementation decisions reflected in prompts and source validation.

## Vector isolation
Public statutes and judgments use separate collections from private case documents. Private retrieval must include server-controlled owner/case filters. This follows the permanent architecture and is implemented as collection/payload conventions.

## Inferred historical decisions
- English-first UI models plus Hindi/Marathi user preferences and multilingual voice language enum are design choices in existing code, not documented historical decisions.
- Phase numbering and feature grouping reflect commits/docs and are not guaranteed to be complete roadmap labels.
