# Chapter 05 — Feasibility Study

A systematic multi-dimensional feasibility evaluation was conducted against the actual Nyaya AI codebase, hardware footprint, external API dependencies, and dataset licence terms.

## 5.1 Technical Feasibility

- **Proven Technology Stack**: Every component in the locked baseline (`React 18`, `Node.js 20 + Express 4`, `Python 3.10+ + FastAPI`, `MongoDB 7+`, `Qdrant`) is production-mature, open-source, and actively integrated in `d:\NyayaAI`.
- **Hybrid Embedding & LLM Performance**: Offloading heavy `2048`-dimensional embedding (`nvidia/nemotron-3.5-embed-1b`), reranking (`nvidia/nemotron-3.5-rerank-8b`), and inference (`nvidia/nemotron-3.5-bolt-e4b`) to NVIDIA NIM APIs eliminates requiring multi-GPU VRAM locally on developer workstations, while Qdrant (`127.0.0.1:6333`) executes fast low-latency ANN vector similarity search in local memory/disk.
- **Voice Fallback Resilience**: When `GEMINI_API_KEY` is absent, `local_pcm_tts.py` leverages native Windows `System.Speech` synthesis at `24 kHz` alongside `faster-whisper` (`local_stt.py`), making full-duplex WebSocket voice feasible offline/locally for speech processing.
- **Checkpoint Ingestion Feasibility**: `sc_kb_ingestion_service.py` streams PDFs from compressed `archive.zip` (`5.12 GB`) in memory/disk-safe incremental batches (`batch-size`), avoiding unzipping `48,294` PDFs at once onto developer SSDs.

## 5.2 Operational Feasibility

- **Unified Developer Launch**: Monorepo npm scripts (`npm run dev:all`, `npm run dev:web`, `npm run dev:server`, `npm run dev:ai`) orchestrate all three runtimes concurrently (`concurrently ^9.1.2`).
- **Role-Tailored Usability**: Tailored navigation sidebars and `FeatureProtectedRoute` ensure Citizens are not overwhelmed by Advocate case-brief matrices, while Lawyers and Admins see role-specific workbenches.
- **Pause/Resume KB Operations**: Administrators can inspect ingestion telemetry, discover datasets, pause/resume batches, and retry transient network failures (`retry_failed` mode) directly via `KnowledgeBasePanel.jsx` or CLI `ingest_sc_kb.py`.

## 5.3 Economic Feasibility

- **Open-Source Core Infrastructure**: MongoDB Community, Qdrant, Node.js, React, Vite, Tailwind, and Python FastAPI carry zero software licensing fees.
- **Cost-Controlled AI & Storage**: Local development leverages private local filesystem storage (`STORAGE_PROVIDER=local`) and local Windows TTS/STT rather than incurring per-minute cloud TTS charges during testing.
- **Scalable Storage Path**: Moving to production object storage requires only setting `STORAGE_PROVIDER`, `STORAGE_BUCKET`, `STORAGE_ENDPOINT`, and access keys without changing application data contracts.

## 5.4 Legal & Licensing Feasibility

A formal licence audit ([legal-dataset-license-assessment.md](../legal-dataset-license-assessment.md)) established clear legal feasibility constraints:
- **Academic Use — Feasible & Active**: Both `IndicLegalQA` (`CC BY 4.0` with mandatory attribution) and Kaggle `indian-supreme-court-judgments` (`CC BY-NC-SA 4.0` for non-commercial academic use) are permitted within the isolated `ACADEMIC_NON_COMMERCIAL` corpus.
- **Commercial Production — Conditional / Currently Blocked**: Deploying Kaggle `CC BY-NC-SA 4.0` data in a paid commercial SaaS product is **not legally feasible** and is explicitly blocked in code by `LicenseSafeguardError`. Commercial readiness requires ingesting directly verified public-domain sources (e.g., official India Code / e-SCR publications) with counsel sign-off into the currently empty `COMMERCIAL_ELIGIBLE` corpus.
