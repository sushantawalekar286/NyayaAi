# Authentication & Token Lifecycle Sequence Diagram

This sequence diagram details user registration, login, stateless JWT access verification, Axios silent token refresh rotation, and logout revocation in `apps/server` and `apps/web`.

```mermaid
sequenceDiagram
    actor User
    participant Web as React AuthContext & Axios
    participant Express as Node Auth Controller
    participant MW as authMiddleware & RBAC
    participant MongoUsers as MongoDB users
    participant MongoSess as MongoDB sessions & audit_logs

    Note over User,MongoSess: Registration & Login Flow
    User->>Web: Submit Email, Password, Role (Citizen / Law Student / Lawyer)
    Web->>Express: POST /api/v1/auth/register (authRateLimiter 30/15m)
    Express->>MongoUsers: Normalize email + bcryptjs hash (12 rounds) + Save
    Express->>MongoSess: Record AuditLog (USER_REGISTERED)
    Express-->>Web: 201 Created + User DTO

    User->>Web: Submit Login Credentials
    Web->>Express: POST /api/v1/auth/login
    Express->>MongoUsers: Verify bcryptjs hash + Check isActive
    Express->>Express: Sign JWT Access Token (15m) + Generate Refresh Token (30d)
    Express->>MongoSess: Store SHA-256(refreshToken) with TTL expiresAt
    Express-->>Web: Set HttpOnly Refresh Cookie + Return Access JWT

    Note over User,MongoSess: Authenticated Request & Silent Refresh
    Web->>MW: GET /api/v1/cases (Authorization Bearer JWT)
    MW->>MW: Verify JWT Signature & Expiry
    MW->>MongoUsers: Confirm User Exists & isActive == true
    MW-->>Web: 200 OK or 401 TOKEN_EXPIRED_OR_INVALID

    opt Access Token Expired (401 Intercepted by Axios)
        Web->>Express: POST /api/v1/auth/refresh (HttpOnly Cookie)
        Express->>MongoSess: Match SHA-256(refreshToken) & Check Not Expired
        Express->>Express: Issue New Access JWT + Rotate Refresh Token Hash
        Express-->>Web: Return Fresh Access Token
        Web->>MW: Replay Original API Request
    end

    Note over User,MongoSess: Logout / Revocation
    User->>Web: Click Logout
    Web->>Express: POST /api/v1/auth/logout
    Express->>MongoSess: Delete Matching Hashed Session Record
    Express-->>Web: Clear Refresh Cookie & End Session
```

## Security Properties Enforced
- **Zero Plaintext Refresh Storage**: Only SHA-256 digests of refresh tokens exist in MongoDB `sessions`.
- **Immediate Deactivation Check**: `authMiddleware` queries `User.findById(decoded.userId)` on protected calls so disabled accounts fail immediately with HTTP `403 ACCOUNT_DISABLED`.
