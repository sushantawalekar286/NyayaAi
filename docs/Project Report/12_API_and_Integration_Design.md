# Chapter 12 — API and Integration Design

## 12.1 Gateway Routing Conventions (`/api/v1/*`)

All client-facing REST traffic routes exclusively through Express on port `5000` using normalized `/api/v1/` prefixes ([apps/server/src/app.js](../../apps/server/src/app.js)):

| Prefix | Route File | Protection Policy |
|---|---|---|
| `/api/v1/health` | `health.routes.js` | Public diagnostics (`/`, `/database`, `/ai`) |
| `/api/v1/auth` | `auth.routes.js` | Rate-limited auth lifecycle (`register`, `login`, `refresh`, `logout`, `forgot-password`, `reset-password`, `me`, `logout-all`) |
| `/api/v1/users` | `user.routes.js` | Authenticated user profile (`GET/PATCH /me`, `GET/PUT /profile`) |
| `/api/v1/legal` | `legal.routes.js` | Authenticated statutory sources, provisions & judgment reads |
| `/api/v1/chat` | `chat.routes.js` | `authMiddleware` + `requirePermission('use_legal_chat')` + `chatPrivateResourceBoundary` |
| `/api/v1/judgments` | `judgment.routes.js` | Authenticated filter/semantic judgment search, `precedent-finder`, compare |
| `/api/v1/research` | `research.routes.js` | `authMiddleware` + `requireFeaturePermission('caseResearch')` (`/assistant`, `/synthesize`, `/situation`) |
| `/api/v1/documents` | `document.routes.js` | `documentStorage` / `documentAnalysis` + ObjectId checks across upload, extract, OCR, classify, summarize, FIR/Notice/Contract analyzers, Doc Chat, Comparison |
| `/api/v1/cases` | `case.routes.js` | `caseSelfService` / `caseWorkspace` + `verifyCaseAccess` + `requireCasePermission(...)` |
| `/api/v1/voice` | `voice.routes.js` | `roleMiddleware(['Citizen', 'Law Student', 'Lawyer', 'Admin'])` + `voicePrivateResourceBoundary` |
| `/api/v1/admin` | `admin.routes.js` | `roleMiddleware(['Admin'])` + `requireUserManagement` / `requireAuditLogAccess` |
| `/api/v1/admin/legal` | `adminLegal.routes.js` | `roleMiddleware(['Admin'])` + `requirePlatformManagement` |

All endpoints conform to standardized response envelopes:
```json
{ "success": true, "data": { ... }, "message": "..." }
```
and structured errors handled centrally by `errorHandler` and `notFoundHandler` (`{ success: false, error: { code, message } }`). See the full gateway-to-AI lifecycle in [diagrams/api_request_flow_diagram.md](diagrams/api_request_flow_diagram.md) and exhaustive endpoint table in [../technical/API_REFERENCE.md](../technical/API_REFERENCE.md).

## 12.2 Server-to-Server Node-to-FastAPI Bridge

Node.js communicates with FastAPI (`http://localhost:8000`) over two authenticated transports:
1. **Internal HTTP Client**: Attaches `X-AI-Service-Secret` (`AI_SERVICE_SECRET`) and server-resolved `X-Legal-Corpus` (`NYAYA_DEPLOYMENT_CORPUS`) on every call across 15 FastAPI router modules (`health`, `chat`, `judgments`, `situation_research`, `document_processing`, `document_intelligence`, `document_summary`, `fir_analysis`, `legal_notice_analysis`, `contract_analysis`, `document_rag`, `document_comparison`, `case_intelligence`, `voice`, `ingestion`).
2. **Duplex WebSocket Proxy (`voice.ws.gateway.js`)**: Upgrades authenticated browser sockets on `/api/v1/voice/ws/:sessionId` and relays frames upstream to FastAPI `/ws/internal/voice/{sessionId}` authenticated by both `X-AI-Service-Secret` and a signed 15-minute HMAC-SHA256 `sessionToken` (`sessionId:userId:expiresAt:caseId`).

## 12.3 Frontend Axios Interception & Silent Refresh

In `apps/web`, Axios attaches the in-memory JWT Bearer token to outgoing `/api/v1/*` calls and intercepts HTTP `401` token expirations cleanly using `POST /api/v1/auth/refresh` (with HttpOnly refresh credentials) before replaying the failed request seamlessly.
