# NyayaAI API Reference

All verified public routes are under `/api/v1`. Authentication is required unless a route is explicitly marked public.

## Standard shape
Successful responses generally use `{ success: true, data: ..., message: ... }`. Errors use centralized `{ success: false, error: ... }` shapes, although some legacy controllers return a simple error string; preserve or update consistently in new work.

## Health
- `GET /api/v1/health` — server health.
- `GET /api/v1/health/database` — MongoDB status.
- `GET /api/v1/health/ai` — FastAPI health bridge.

## Authentication
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`
- `GET /auth/me` — authenticated
- `POST /auth/logout-all` — authenticated

## Users
- `GET/PATCH /users/me`
- `GET/PUT /users/profile`

## Admin
- `GET /admin/users`
- `GET /admin/users/:userId`
- `PATCH|PUT /admin/users/:userId/status`
- `PATCH /admin/users/:userId/role`
- `GET /admin/audit-logs`
These routes should remain Admin-protected; verify role middleware in the relevant controller/routes before changes.

## Cases
- `POST/GET /cases`
- `GET/PUT/DELETE /cases/:caseId`
- Members: `GET/POST /cases/:caseId/members`; `PUT/DELETE /cases/:caseId/members/:memberId`
- Documents: `GET /cases/:caseId/documents`; `POST /cases/:caseId/documents/upload-intent`; `POST /cases/:caseId/documents`
- Evidence: `GET/POST /cases/:caseId/evidence`; `GET/PUT/DELETE /cases/:caseId/evidence/:evidenceId`
- Timeline: `GET/POST /cases/:caseId/timeline`; `PUT/DELETE/POST verify /cases/:caseId/timeline/:eventId[/:verify]`
- Parties: `GET/POST /cases/:caseId/parties`; `GET/PUT/DELETE /cases/:caseId/parties/:partyId`; `POST verify` variant
- Issues: `GET/POST /cases/:caseId/issues`; `GET/PUT/DELETE /cases/:caseId/issues/:issueId`; `POST verify` variant
- Intelligence: `POST generate`; `GET status`, active report, history, report/version, `POST retry`
- Precedents: `POST/GET /cases/:caseId/precedents`; `GET/PATCH/DELETE /cases/:caseId/precedents/:precedentId`

All case routes authenticate. `use_case_workspace` gates professional case members, evidence, timeline, party, issue, intelligence, and precedent APIs. Core case CRUD and case-document list/upload-intent APIs use the separate `manage_own_cases` and `manage_own_documents` permissions so denying Case Workshop does not deny permitted own-case access. Scoped resources additionally require case ownership or accepted membership and their relevant per-case permission; case owners do not receive access to another user's standalone documents.

## Documents
- Upload/list: `POST /documents/upload`, `GET /documents`
- Metadata/download/delete: `GET/DELETE /documents/:docId`; `GET download`, `GET download-url`
- Processing/extraction/classification/metadata: process, processing-status, extraction, classify, classification, metadata
- Summary/FIR/legal notice/contract: create, get, status, retry routes for each feature
- Indexing: `POST /documents/:docId/index`, `GET /documents/:docId/indexing-status`
- OCR: `GET /documents/ocr-status`
- Document chat: `POST/GET/DELETE /documents/chat/sessions[/sessionId]`, message POST/GET
- Comparisons: `POST/GET /documents/comparisons`; get/status/retry/delete by comparison ID

All document routes require authentication. Upload/list/metadata/download/download-URL/delete operations require `manage_own_documents`; document analysis operations separately require `use_document_analysis`. A case-bound upload additionally requires case ownership or accepted membership with `manage_documents`. Direct document access requires document ownership, case ownership, or accepted case membership with `view_documents`. Admin role does not bypass ownership. Document path IDs must be 24-character hexadecimal ObjectIds.

## Chat
- Vector status: `GET /chat/vector-status`
- Conversations: `GET/POST /chat/conversations`; `GET/PATCH/DELETE /chat/conversations/:convId`
- Messages: `POST /chat/conversations/:convId/messages`; stop; regenerate by message ID
Streaming is selected by query/body `stream=true` or `Accept: text/event-stream`.

The application mounts authentication and the `use_legal_chat` permission before the existing Chat router. All canonical roles retain Chat feature access. Existing controller ownership checks continue to protect non-Admin access; the outer boundary restricts Admin conversation-ID access to the conversation owner and requires case ownership or accepted membership for case-linked conversations.

## Judgments and legal sources
- `GET /legal/sources[/:id]`
- `GET /legal/provisions[/:id]`
- `GET /legal/judgments[/:id]`
- `GET /judgments/search`
- `POST /judgments/semantic-search`
- `POST /judgments/precedent-finder`
- `GET /judgments/by-statute`
- `POST /judgments/compare`
- `GET /judgments/:id/summary|/:id`

## Research
- `POST /research/assistant`
- `POST /research/synthesize`
- `POST /research/situation`
All three require authentication and `use_case_research`. Case-linked synthesis additionally requires case ownership or accepted membership with `view_research`. Situation research is currently request/response only; saved research history, export, and case association endpoints are not implemented.

## Voice
- `POST /voice/sessions`
- `GET /voice/sessions`
- `GET /voice/sessions/:sessionId`
- `POST /voice/sessions/:sessionId/turns` — authenticated transcript submission; Node validates session ownership, forwards to internal FastAPI, and persists the resulting user/assistant turns.
- `POST /voice/sessions/:sessionId/interrupt`
- `POST /voice/sessions/:sessionId/end`
- `GET /voice/sessions/:sessionId/transcript`
All require authentication.

The application additionally restricts Voice API access to canonical roles. Existing session controllers retain their per-user checks; the outer boundary prevents Admin access to another user's session and requires case ownership or accepted membership for case-linked sessions. Session lists remain filtered to the authenticated user.

Internal FastAPI voice HTTP routes are protected by `X-AI-Service-Secret` and are called only by Node:
- `POST /api/v1/internal/voice/sessions/:sessionId/token`
- `POST /api/v1/internal/voice/sessions/:sessionId/turns`
- `POST /api/v1/internal/voice/sessions/:sessionId/interrupt`
- `POST /api/v1/internal/voice/sessions/:sessionId/end`

The browser uses local Web Speech recognition and SpeechSynthesis. It does not call FastAPI or send raw microphone audio to the AI service.

## Verified internal FastAPI routes
Internal routes include health, chat generate/stream/search, Qdrant health, judgments, research, document extraction/classification/summary/FIR/notice/contract/comparison/RAG, case intelligence, ingestion, and `WS /ws/internal/voice/:sessionId`. All HTTP routes are intended to require `X-AI-Service-Secret` except where implementation has aliases or route omissions; deployment must keep the service non-public.
