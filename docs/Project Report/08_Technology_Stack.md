# Chapter 08 — Technology Stack

Every technology in Nyaya AI adheres strictly to the frozen architectural baseline verified in [package.json](../../package.json), [apps/web/package.json](../../apps/web/package.json), [apps/server/package.json](../../apps/server/package.json), [apps/ai-service/requirements.txt](../../apps/ai-service/requirements.txt), and [config.py](../../apps/ai-service/app/core/config.py).

## 8.1 Frontend Stack (`apps/web`)

| Component | Package / Version | Role in Nyaya AI |
|---|---|---|
| UI Library | `react` (`^18.3.1`), `react-dom` (`^18.3.1`) | Component-driven interface & Hooks state management |
| Build Tooling | `vite` (`^6.0.7`), `@vitejs/plugin-react` (`^4.3.4`) | Fast ESM bundling & HMR dev server (Port `5173`) |
| Styling | `tailwindcss` (`^4.0.0`), `@tailwindcss/vite` (`^4.0.0`) | Responsive utility styling & accessible typography |
| Routing | `react-router-dom` (`^6.28.0`) | Declarative layouts & `FeatureProtectedRoute` RBAC wrappers |
| HTTP & Icons | `axios` (`^1.7.9`), `lucide-react` (`^0.468.0`) | JWT refresh interceptors & domain iconography |
| Audio APIs | Web Audio `AudioWorkletNode`, `AudioBufferSourceNode` | Browser `16 kHz` PCM mic capture & `24 kHz` streamed playback |

## 8.2 Main Backend Stack (`apps/server`)

| Component | Package / Version | Role in Nyaya AI |
|---|---|---|
| Runtime & Web | Node.js `v20+`, `express` (`^4.21.2`) | Public `/api/v1/*` API gateway (Port `5000`) |
| Database ODM | `mongoose` (`^8.9.5`) | Schema enforcement across 25 `nyaya_ai` collections |
| Auth & Crypto | `jsonwebtoken` (`^9.0.3`), `bcryptjs` (`^3.0.3`), Node `crypto` | 15m JWTs, 12-round password hashing, SHA-256 session tokens |
| Edge Security | `helmet` (`^8.0.0`), `cors` (`^2.8.5`), `express-rate-limit` (`^7.5.0`) | Security headers, origin checks, tiered brute-force limits |
| Transport & Uploads | `ws` (`^8.23.1`), `axios` (`^1.7.9`), `cookie-parser`, custom `upload.middleware.js` | Voice WS proxy & hardened binary upload validation |

## 8.3 AI & Intelligence Stack (`apps/ai-service`)

| Component | Package / Model | Role in Nyaya AI |
|---|---|---|
| Web & Schemas | `fastapi >= 0.115.0`, `uvicorn >= 0.32.0`, `pydantic >= 2.9.0` | Internal ASGI service (Port `8000`) & strict output contracts |
| HTTP & Vectors | `httpx >= 0.27.0`, `qdrant-client >= 1.12.0`, `numpy >= 1.26.0` | Async NIM calls & `2048`-dim Cosine vector operations |
| PDF & OCR Stack | `pypdf >= 5.0`, `pypdfium2 >= 4.30`, `Pillow >= 10.0`, `pytesseract`, `rapidocr-onnxruntime >= 1.4` | Multi-stage text extraction & scanned judgment/FIR OCR |
| Generative LLM | `nvidia/nemotron-3.5-bolt-e4b` | Legal reasoning, analysis synthesis, summarization & structured JSON |
| Embedding Model | `nvidia/nemotron-3.5-embed-1b` (`2048` dimensions) | Dense query & document chunk embeddings across all corpora |
| Rerank & Parse | `nvidia/nemotron-3.5-rerank-8b`, `nvidia/nemotron-3.5-parse` | Semantic context reranking & structured parsing fallback |
| Local & Cloud Voice | `faster-whisper` (optional local STT), Windows `System.Speech`, `gemini-2.5-flash-native-audio-preview-12-2025` (optional) | Full-duplex speech synthesis & recognition (`local_pcm_rag` / `gemini_live`) |

## 8.4 Storage & Orchestration Tooling
- **MongoDB `v7+`**: Local `127.0.0.1:27017` (`nyaya_ai`).
- **Qdrant `v1.9+`**: Local `127.0.0.1:6333`.
- **Root Monorepo (`package.json`)**: `concurrently ^9.1.2` managing `dev:web`, `dev:server`, `dev:ai`, and `dev:all`.
- **Automated Testing**: Built-in Node.js test runner (`node --test`, `25` suites) & Python `pytest` (`32` suites).
