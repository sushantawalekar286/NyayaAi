# NyayaAI Folder Structure

## Root
- `package.json`: npm workspaces and convenience scripts for web, Node, and FastAPI.
- `AGENTS.md`: permanent locked architecture policy.
- `.github/copilot-instructions.md`: concise Copilot coding instructions.
- `docs/`: architecture and implementation phase documentation.
- `docs/project-context/`: this reusable repository knowledge set.
- `data/`: legal corpus raw/processed/metadata/log storage.
- `storage/`: private document storage and other runtime artifacts.

## Frontend: `apps/web/src`
- `main.jsx`: React entry point.
- `App.jsx`: application bootstrap.
- `routes/AppRoutes.jsx`: public, protected, and admin routes.
- `layouts/`: public, auth, and application layouts.
- `features/auth/`: auth context, guard components, auth service, and hook.
- `services/`: Axios client plus chat, case, document, judgment, and voice services.
- `pages/`: route-level screens and feature components.
- `components/`: reusable layout and UI primitives.

Add a frontend feature by reusing the existing route, layout, auth, service, and page conventions. Check `pages/` and `services/` before adding a duplicate API client.

## Node gateway: `apps/server/src`
- `app.js`: middleware and `/api/v1` route mounting.
- `server.js`: startup and MongoDB connection lifecycle.
- `routes/`: Express endpoint definitions.
- `controllers/`: HTTP validation, ownership, orchestration, and response handling.
- `services/ai.service.js`: Node-to-FastAPI calls.
- `services/storage.service.js`: private local storage abstraction.
- `services/email.service.js`, `legalSync.service.js`: email and corpus synchronization.
- `models/`: Mongoose schemas and indexes.
- `middleware/`: auth, role, case access, upload, rate limit, and errors.
- `utils/`: JWT, password, cookies, and audit helpers.
- `tests/`: Node `node --test` coverage.

## FastAPI: `apps/ai-service/app`
- `main.py`: FastAPI application and router registration.
- `core/config.py`: environment-backed Pydantic settings and model allowlists.
- `api/routes/`: internal HTTP and WebSocket endpoints.
- `schemas/`: Pydantic request/response contracts.
- `services/`: RAG, embeddings, Qdrant, extraction, legal analysis, ingestion, and voice modules.
- `tests/`: Python service tests.

## Where to add features
- Public HTTP route: Express route/controller, plus frontend service/page only after Node API is defined.
- MongoDB entity: Mongoose model and migration documentation before schema change.
- Gemini/Qdrant/internal analysis: FastAPI route/schema/service, then Node gateway integration.
- Private document/case data: Node authorization plus normalized MongoDB references plus Qdrant tenant filters.
