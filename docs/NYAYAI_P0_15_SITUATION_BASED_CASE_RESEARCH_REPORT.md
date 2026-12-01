# NyayaAI P0.15 — Situation-Based Case Research Report

## Status summary

| Area | Status | Evidence / limitation |
|---|---|---|
| Initial audit and reuse of existing research services | PASS | Existing authenticated legal research, judgment retrieval, precedent, citation verification, and corpus retrieval were inspected and reused. |
| Situation-based UI and public API | PASS | Added to the existing Research page and authenticated `/api/v1/research` router. |
| Structured fact extraction and independent side analyses | PASS (tests) | Pydantic schemas validate model output; prosecution and defence are separate generation calls when legal context is retrieved. Live Nemotron operation is **NOT VERIFIED**. |
| Source-backed statutory references | PARTIAL | Model-suggested references are accepted only when Act, section, source ID, and chunk ID match retrieved corpus records. This is not independent Gazette verification; corpus coverage is **NOT VERIFIED**. |
| Judgment references | PARTIAL | Judgment details are sourced from retrieved records and unmatched model references are discarded. Citations remain pending primary-source verification. |
| Statutory transition handling | PARTIAL | The conduct date selects an IPC/BNS starting point and attempts to retrieve repeal/savings provisions. Applicability of procedure/evidence codes stays unresolved without verified proceeding status and source text. |
| Focused automated tests | PASS | Python situation service/route tests: 6 tests passed and 8 scenario subtests passed. Node legal research tests: 18/18 passed. |
| Frontend build | PASS | `npm run build:web` passed; Vite reported the existing large-chunk warning. |
| Live end-to-end provider and corpus behavior | NOT VERIFIED | No live Nemotron call was made. Qdrant endpoint/inventory observations conflict with existing project-context documentation; see audit findings. |

This feature provides preliminary research assistance, not a judicial determination or legal advice. It does not claim exhaustive coverage or production readiness.

## Initial audit findings

The existing Research module already includes authenticated research synthesis, judgment search and details, precedent discovery, saved research, and legal retrieval. The Python service already provides statutory retrieval, judgment retrieval, citation verification, and the configured NVIDIA Nemotron generation service. Reimplementing those systems would duplicate existing functionality, so P0.15 adds a focused situation-analysis flow over these services.

| Existing reusable capability | Reuse in P0.15 |
|---|---|
| Existing Research page and authenticated research routes | Added a situation tab and endpoint rather than a new page or router. |
| `RetrievalService` and statutory corpus | Retrieves statutory context and transition/savings provisions. |
| `JudgmentRetrievalService` and judgment corpus | Retrieves candidate judgment chunks for both sides of the analysis. |
| `CitationVerifier` | Verifies supported references against retrieved context and contributes source/verification metadata. |
| NVIDIA Nemotron generation service | Generates structured facts, prosecution analysis, and defence analysis. |
| Shared internal-secret authentication | Protects the FastAPI route called by Node. |

The existing functionality did not provide a natural-language situation form, a validated fact/timeline schema with provenance labels, separate prosecution and defence outputs, or the new feature's strict mapping of model-suggested sections and judgments back to retrieved chunk records. These capabilities are implemented as an extension, not as a second retrieval system.

### Corpus and Qdrant audit

The P0.15 read-only Qdrant inspection observed `legal_statute_chunks` with 2,808 points, `legal_judgment_chunks` with 27 points, and `case_document_chunks` with 0 points; all three reported 2,048 dimensions. That differs from the application's documented 768-dimensional embedding configuration and may make those collections incompatible. No collection was created, modified, or re-embedded.

This observation conflicts with the existing project-context note that the local Qdrant collection list is empty. The endpoint identity/provenance discrepancy was not resolved during this feature, and the point counts do not prove corpus completeness, legal validity, embedding provenance, or that the application can safely use semantic retrieval. Treat live corpus/search readiness as **NOT VERIFIED** until the endpoint and dimension discrepancies are reconciled.

## Architecture and implementation

The flow preserves the established architecture:

1. React renders the form and report inside the existing Research page.
2. The browser calls authenticated `POST /api/v1/research/situation` through the existing Axios setup.
3. Node validates the request and forwards it to FastAPI with `X-AI-Service-Secret`; Node remains the public gateway.
4. FastAPI validates request and generated-output schemas, retrieves statutes and judgments, and invokes Nemotron for structured analysis.
5. FastAPI checks model references against retrieved records and returns source/verification metadata; Node wraps the response in the established success envelope.

The feature adds no MongoDB model, persistence path, collection, or schema migration. Supporting document uploads are not enabled because this new flow has not established a safe, case-authorized upload contract.

## Fact extraction design

The user may provide an ordinary-language situation and optional date, location, involved parties, actions, and evidence descriptions. Only the situation description is required. Request fields and model output are length/type constrained; unknown optional facts are allowed.

Nemotron is instructed to distinguish `USER_REPORTED`, `AI_INFERRED`, and `UNKNOWN` information; preserve contradictions; avoid determining guilt; and mark user-described evidence as reported rather than independently verified. Structured output captures parties/roles, timeline, actions, harm/loss, evidence, missing or contradictory facts, and follow-up questions. Date follow-up is added when no date can be normalized.

## Prosecution and defence analysis

Prosecution and defence are separate Nemotron JSON generations over the same extracted facts and retrieved legal context. The prosecution schema carries potential offence provisions, ingredients, linked fact IDs, gaps/contradictions, evidence needs, and source-backed procedural requirements. The defence schema carries possible legal bases, applicability conditions, supporting/weakening facts, and additional facts needed.

An offence is retained only when its Act, section, source ID, and chunk ID exactly match a citable retrieved statute and at least one referenced ingredient fact ID exists. A defence is retained only with a matched statutory legal basis or a retrieved judgment chunk. Invalid fact IDs and unmatched legal references are removed and counted. Results are labeled as potential, not confirmed; no legal findings are generated if retrieval returns no statutory or judgment context.

These safeguards constrain unsupported references but cannot establish that the underlying corpus is complete, current, or authoritative.

## Retrieval, precedent, and citation verification

Statutory and judgment context comes from the existing retrieval services. The service uses retrieved records—not free-form model output—for section headings, case names, courts, dates, citations, and source identifiers. Unmatched statute/case/citation references in generated narrative text are removed; structured references must map back to retrieved chunks. The existing citation verifier is also run against the accepted analysis.

Judgment authority labels are qualified by the retrieved court/corpus metadata (for example, Supreme Court authority subject to overruling status and High Court effect subject to territorial jurisdiction). They are not independent judicial-status checks. Judgment references are labeled `PENDING_PRIMARY_SOURCE_VERIFICATION`; statutory references are labeled as corpus matches and not independent official-source verification. If retrieval yields no relevant judgments, the result reports none rather than inventing a citation.

## Statutory version and temporal handling

The service parses common date forms and treats conduct before 1 July 2024 as an IPC starting point and conduct on/after that date as a BNS starting point. For a parseable conduct date it attempts exact retrieval of BNS section 358, BNSS section 531, and BSA section 170 transition/savings text and reports when those sources are missing.

This is a research starting point, not a final applicability determination. Procedural and evidence-code applicability remains unresolved pending proceeding status and verified savings provisions. No automatic equivalence between IPC/CrPC/IEA and BNS/BNSS/BSA is asserted. Jurisdiction, limitation, and other defenses remain dependent on retrieved sources and complete facts.

## Files created and modified for P0.15

**Created**

- `apps/ai-service/app/schemas/situation_research.py`
- `apps/ai-service/app/api/routes/situation_research.py`
- `apps/ai-service/app/services/situation_research_service.py`
- `apps/ai-service/tests/test_situation_research_service.py`
- `apps/ai-service/tests/test_situation_research_routes.py`
- `apps/server/src/controllers/situationResearch.controller.js`
- `apps/server/src/services/situationResearch.ai.service.js`
- `apps/web/src/pages/Research/components/SituationResearchTab.jsx`
- `apps/web/src/services/situationResearch.service.js`

**Modified**

- `apps/server/src/routes/research.routes.js`
- `apps/server/tests/legal-research.test.js`
- `apps/web/src/pages/Research/ResearchPage.jsx`
- `docs/api-contracts.md`
- `docs/project-context/ARCHITECTURE.md`
- `docs/project-context/AI_PIPELINE.md`
- `docs/project-context/FEATURE_STATUS.md`
- `docs/project-context/PROJECT_OVERVIEW.md`

The existing FastAPI application registration was reused without modification.

No P0.15 changes were made to Legal Chat, Voice, authentication/RBAC, user management, environment secrets, MongoDB data models, or Qdrant collections.

## API endpoints

| Endpoint | Access | Purpose |
|---|---|---|
| `POST /api/v1/research/situation` | Authenticated through the existing research router | Accepts situation text and optional context; returns the structured A–K research data in the standard Node success envelope. |
| `POST /api/v1/internal/research/situation` | Internal only; requires `X-AI-Service-Secret` | FastAPI analysis endpoint called by Node. |

Public request fields: `situation` (10–12,000 characters), and optional `incidentDate`, `location`, `peopleInvolved`, `actionsTaken`, and `evidenceAvailable`, each with bounded lengths. The new form does not accept uploads.

## Test results

- Python:
  - `apps/ai-service/tests/test_situation_research_service.py`
  - `apps/ai-service/tests/test_situation_research_routes.py`
  - **6 passed; 8 scenario subtests passed.**
- Node:
  - `apps/server/tests/legal-research.test.js`
  - **18 passed, 0 failed.**
- Frontend:
  - `npm run build:web`
  - **Passed** with a Vite chunk-size warning.
- Python compile check: **Passed**.
- `git diff --check` on the P0.15 changes: **Passed**.

The scenario tests cover alleged unlawful arrest, theft, breach of contract with no matching source, assault, insufficient facts, contradictory facts, and pre-/post-1 July 2024 incidents. They also check independent prosecution/defence generation, unsupported statutory-reference rejection, judgment source matching, and empty-retrieval behavior. These are mocked/service-level tests; they do not prove live Nemotron or Qdrant behavior. Existing Legal Chat behavior was not changed; the focused legal-research regression suite passed. Voice files were not edited by this feature.

## Data preservation evidence

- The new analysis path is request/response-only and adds no MongoDB write or model.
- The new retrieval path calls the existing retrieval services; no Qdrant write, collection modification, or re-embedding was introduced.
- The Qdrant inventory was read-only.
- Python service tests use test doubles; route tests replace the service call.
- The Node legal-research suite uses the separate `nyaya_ai_research_test` database.
- No environment secret was changed; no commit or push was made.

## Remaining limitations

- **NOT VERIFIED:** live NVIDIA Nemotron generation and end-to-end Node-to-FastAPI operation.
- **NOT VERIFIED:** Qdrant endpoint identity, embedding provenance, semantic retrieval readiness, and corpus completeness; observed point counts conflict with existing local-Qdrant documentation, and reported 2,048-dimensional collections differ from the documented 768-dimensional embedding configuration.
- **PARTIAL:** statutory references match retrieved corpus chunks, not independently verified official primary sources; the corpus may omit relevant provisions or updates.
- **PARTIAL:** judgment citations and current precedential status require primary-source verification.
- **PARTIAL:** transition handling reports a starting point and attempts savings-source retrieval, but cannot resolve procedural/evidentiary applicability without case-specific proceeding details and verified sources.
- **NOT IMPLEMENTED:** document upload in this interface.
- This is not exhaustive legal coverage, a legal opinion, or a substitute for review by a qualified Indian advocate.
