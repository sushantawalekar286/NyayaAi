# NyayaAI – Architecture Freeze & Governance Contract (LOCKED)

> **Document Status: STRICTLY LOCKED**  
> **Effective From:** Post-Phase 2 Verification  
> **Applicability:** All Future Development Phases (Phase 3 through Phase 12)

---

## 1. Frozen Baseline Summary

The technical specifications of **NyayaAI** are formally frozen. The stack, data architecture, and service boundaries established herein cannot be altered without explicit, written user consent.

### 1.1 Technology Stack Lock

```
Frontend:
  - Framework: React 18
  - Tooling: Vite 6
  - Language: JavaScript (ESModules) [TypeScript strictly prohibited]
  - Styling: Tailwind CSS v4
  - State/Routing: React Router v6
  - HTTP: Axios

Application Gateway:
  - Runtime: Node.js (v20+)
  - Server: Express.js (v4+)
  - Data Modeling: Mongoose (v8+)
  - API Prefix: /api/v1/

AI Processing Microservice:
  - Runtime: Python (v3.10+)
  - Framework: FastAPI + Uvicorn
  - Model Provider: Google Gemini API (GenAI SDK)
  - Data Validation: Pydantic v2

Persistence & Storage:
  - Primary Database: MongoDB 7+ (Database: nyaya_ai)
  - Vector Engine: Qdrant 1.9+ (Hybrid Dense + Sparse)
  - File Repository: Private S3-Compatible Object Storage
```

---

## 2. Frozen Collection Inventory (25 Collections)

The following collection names, relationships, and schema models are frozen:

1. `users`
2. `sessions`
3. `notifications`
4. `audit_logs`
5. `cases`
6. `case_members`
7. `documents`
8. `evidence_items`
9. `timeline_events`
10. `conversations`
11. `messages`
12. `analysis_runs`
13. `research_queries`
14. `saved_references`
15. `legal_sources`
16. `legal_provisions`
17. `judgments`
18. `drafts`
19. `courtroom_sessions`
20. `courtroom_messages`
21. `academy_subjects`
22. `lessons`
23. `quizzes`
24. `quiz_attempts`
25. `student_progress`

---

## 3. Strict Rules for Architecture Changes

Any proposal to modify the architecture must satisfy all criteria below before presentation to the project owner:

1. **Explicit Justification**: Detailed explanation of why the existing stack cannot satisfy the requirement.
2. **Exhaustion of Current Stack**: Proof that MongoDB, Node.js, FastAPI, or Qdrant cannot support the feature through schema or query optimization.
3. **Written Approval Required**: An architecture modification is void unless approved explicitly by the project owner in writing.
4. **No Silent Changes**: Engineers and AI agents are strictly forbidden from silently adding dependencies, introducing new databases, or renaming collection fields.

---

## 4. Database Migration & Schema Evolution Policy

When an approved schema change is authorized, the implementation must adhere to this protocol:

### 4.1 Schema Modification Procedure
1. **Document Existing State**: Record the active Mongoose schema and index footprint.
2. **Draft Proposed State**: Detail new fields, deprecated fields, and index adjustments.
3. **Verify Backward Compatibility**:
   - New fields MUST be optional or provide sensible defaults.
   - Deprecated fields MUST NOT be deleted immediately; they must enter a deprecation cycle.
4. **Draft Standalone Migration Script**:
   - Migration scripts reside in `apps/server/src/migrations/`.
   - Scripts must execute non-destructive transformations (e.g. `$set`, `$rename`).
   - Scripts must include an idempotency check (`dryRun: true/false`).
5. **Rollback Strategy**:
   - Every migration script must be paired with an inverse down-migration script.
6. **Zero Data Deletion Mandate**:
   - Existing user case dossiers, evidence records, and research histories must NEVER be purged during a migration.

---

## 5. Escalation Protocol

If an engineer or AI assistant encounters an impasse where a planned feature appears incompatible with the locked architecture:
1. **STOP IMMEDIATELY**.
2. Do not attempt an ad-hoc workaround or introduce third-party services.
3. Formulate an Architecture Incompatibility Report outlining:
   - The user feature or requirement.
   - The specific constraint in the locked architecture causing the block.
   - The smallest viable architecture adjustment proposed.
4. Submit the report to the project owner and await explicit direction.
