# API Request Lifecycle Flow Diagram — Express Gateway to Internal FastAPI

This diagram shows the exact middleware pipeline executed for every REST request arriving at Node.js (`apps/server/src/app.js`), including security checks, case tenancy validation, internal AI forwarding, and standardized error formatting.

```mermaid
flowchart TD
    ClientReq["HTTP Request from Browser to :5000/api/v1/..."]
    HelmetCors["1. Helmet Headers + Strict CORS Origin Validator"]
    RateLim["2. Global /api Rate Limiter - 500 req per 15 min"]
    BodyParse["3. JSON / URL-Encoded (10mb) or Multipart File Parser"]
    RouteAuth{"Protected Route?"}
    PublicExec["Execute Public Handler - health or auth"]
    VerifyJWT["4. authMiddleware - Validate Bearer JWT & isActive"]
    CheckRBAC["5. roleMiddleware / requireFeaturePermission(feature)"]
    CheckBoundary{"Private Case, Chat, Doc or Voice Route?"}
    VerifyTenancy["6. verifyCaseAccess / Owner Check / ObjectId Format"]
    Controller["7. Express Controller Business Logic"]
    NeedAI{"Requires AI Microservice?"}
    MongoOnly["Query/Update MongoDB or Stream Private Storage"]
    BuildInternal["Attach X-AI-Service-Secret & X-Legal-Corpus Header"]
    FastAPICall["8. HTTP Call to FastAPI :8000 /internal/..."]
    PersistAndWrap["9. Persist Results & AuditLog + Format Standard JSON Envelope"]
    ErrHandler["Centralized Error Handler - errorHandler / notFoundHandler"]
    ClientResp["HTTP JSON Response { success, data, message }"]

    ClientReq --> HelmetCors --> RateLim --> BodyParse --> RouteAuth
    RouteAuth -->|"No"| PublicExec --> ClientResp
    RouteAuth -->|"Yes"| VerifyJWT --> CheckRBAC --> CheckBoundary
    CheckBoundary -->|"Yes"| VerifyTenancy --> Controller
    CheckBoundary -->|"No"| Controller
    Controller --> NeedAI
    NeedAI -->|"No"| MongoOnly --> PersistAndWrap --> ClientResp
    NeedAI -->|"Yes"| BuildInternal --> FastAPICall --> PersistAndWrap --> ClientResp

    VerifyJWT -.->|"401 Unauthorized"| ErrHandler
    CheckRBAC -.->|"403 Forbidden"| ErrHandler
    VerifyTenancy -.->|"403/404 Case Access Denied"| ErrHandler
    FastAPICall -.->|"4xx/5xx Internal Error"| ErrHandler
    ErrHandler --> ClientResp
```

## Gateway Enforcement Checklist
- **No Unauthenticated Leakage**: All business modules (`/cases`, `/documents`, `/chat`, `/judgments`, `/research`, `/voice`, `/admin`) require valid JWT authentication before entering route handlers.
- **Standard Error Envelope**: Invalid IDs, RBAC violations, and downstream AI errors are normalized through `error.middleware.js` without leaking stack traces in production.
