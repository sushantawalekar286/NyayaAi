# NyayaAI Repository Instructions

## Project
NyayaAI is an Indian legal intelligence platform for citizens, law students, and legal professionals. Preserve the existing three-layer architecture: React/Vite browser UI → Node.js/Express public API gateway → Python/FastAPI internal AI worker.

## Permanent architecture
- Frontend: React 18, Vite, JavaScript ESModules, Tailwind CSS, React Router v6, Axios, Lucide React. Do not introduce TypeScript or replace the UI stack.
- Backend: Node.js 20+, Express 4, Mongoose 8, MongoDB `nyaya_ai`. Public endpoints use `/api/v1/`.
- AI: Python 3.10+, FastAPI, Pydantic v2, Google Gemini, Qdrant. FastAPI is internal-only and must be reached through Node.js with `X-AI-Service-Secret`.
- Storage: private object-storage semantics; current implementation is a private local filesystem simulator, not a live S3/MinIO/R2 integration.
- Do not add PostgreSQL, GraphQL, alternate backend frameworks, Redux, or other frozen-stack substitutions without explicit approval.

## Before changing code
1. Read [project context](../docs/project-context/PROJECT_OVERVIEW.md), [architecture](../docs/project-context/ARCHITECTURE.md), and the relevant API/model/AI documents.
2. Inspect existing routes, controllers, services, models, Pydantic schemas, React services, and tests that cover the area.
3. Search for an existing implementation before creating a component, model, route, or service. Never silently duplicate functionality.
4. Preserve current public routes and existing fields/enums; collection and API-breaking changes require documented migration and rollback plans.

## Security and authorization
- Require `authMiddleware` on protected Express routes. Enforce case/document ownership or accepted membership in case middleware/controllers.
- Never trust client-supplied `ownerId`, `userId`, `caseId`, or authorization filters when they bypass server checks. Node.js must derive tenant filters.
- Private case chunks in Qdrant must use server-verified `owner_user_id` and `case_id` filters.
- Never expose Gemini API keys, AI service secrets, JWT secrets, refresh tokens, or password/reset hashes to the browser.
- Refresh tokens must be SHA-256 hashed in MongoDB; user passwords use bcrypt.
- Normalize email addresses and preserve standard Node JSON envelopes:
  `{ success: true, data: ..., message: ... }` or the established centralized error shape.

## AI and legal-grounding rules
- Keep Gemini calls, embeddings, Qdrant access, OCR, RAG, and document/voice processing in the Python service.
- Do not claim a provider integration is live unless credentials and an actual provider call are verified.
- Distinguish Gemini success, deterministic fallbacks, mock vectors, and unavailable providers. Preserve existing fallback behavior.
- Never fabricate Indian statutes, sections, judgments, citations, ratios, or penalty details.
- Keep colonial and replacement statutes temporally distinct (for example IPC/CrPC/IEA versus BNS/BNSS/BSA). Clearly label allegations versus proven facts.
- Retrieval answers must disclose missing corpus context and supported/unsupported citations.

## Frontend
- Use the existing Axios instance and `setAccessToken`; do not move refresh-token handling or auth state into new implementations.
- Keep route guards, existing layouts, page structure, Lucide icons, and Tailwind conventions.
- Use React 18 hooks and JavaScript JSX. Add loading, error, and authorization states to new or changed flows.
- The virtual courtroom is currently a UI simulation unless and until a backend/AI route is implemented.

## Testing and verification
- Add focused tests for each behavior change and preserve existing tests. Server tests use Node `node --test`; Python tests use pytest/unittest conventions in `apps/ai-service/tests`.
- Run the smallest relevant test command first, then broader tests for cross-module changes.
- After frontend changes, run `npm run build:web` and report the result.
- Do not modify application source for documentation-only tasks.

## Git and documentation
- Never discard, reset, stash, or commit uncommitted user changes without explicit instruction.
- Report exact files changed and verification results.
- Update `docs/project-context/` whenever architecture, APIs, models, or implementation status materially changes. Use `NOT VERIFIED`, `PARTIALLY IMPLEMENTED`, `NOT IMPLEMENTED`, or `MOCKED / LIVE INTEGRATION NOT VERIFIED` rather than overstating status.
- Keep changes surgical and avoid unrelated refactoring.
