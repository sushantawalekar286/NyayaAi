# NyayaAI — Phase 9 API Contracts Specification
## Case Intelligence REST Endpoints & Data Transfer Envelopes

> **STATUS: API CONTRACTS SPECIFICATION (LOCKED)**  
> **GATEWAY: Node.js / Express (:5000) | PREFIX: `/api/v1/cases/:caseId`**  
> **AUTH: Bearer JWT + `verifyCaseAccess` + `requireCasePermission`**

---

## 1. Unified Design Standards & Response Envelopes

### 1.1 Success Response Envelope
All Phase 9 endpoints strictly conform to the system-wide standardized JSON envelope:
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "totalPages": 3
  },
  "message": "Human-readable operational confirmation"
}
```

### 1.2 Error Response Envelope
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CONSTANT",
    "message": "Descriptive, client-safe error message",
    "details": { ... }
  }
}
```

### 1.3 Standard Error Codes
| HTTP Status | Error Code | Meaning |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Request payload failed schema validation or parameter checks |
| `400` | `INVALID_ID` | Invalid MongoDB ObjectId format |
| `401` | `UNAUTHORIZED` | Missing, expired, or invalid JWT access token |
| `403` | `FORBIDDEN` | User does not own the case and is not an accepted case collaborator |
| `403` | `INSUFFICIENT_CASE_PERMISSIONS` | Role lacks required permission (e.g. `manage_evidence`, `edit_strategy`) |
| `404` | `CASE_NOT_FOUND` | Specified case ID does not exist or is soft-deleted |
| `404` | `RESOURCE_NOT_FOUND` | Specified timeline event, party, or issue not found in the case |
| `409` | `CONFLICT` | Concurrent analysis already in progress or duplicate party/issue |
| `500` | `SERVER_ERROR` | Unhandled internal exception |

---

## 2. Case Intelligence Synthesis Endpoints

### 2.1 Trigger Case Intelligence Generation
* **Route:** `POST /api/v1/cases/:caseId/intelligence/generate`
* **Permission Required:** `edit_strategy` (Owner, Lead Counsel, Associate)
* **Description:** Initiates multi-document analysis, cross-party resolution, chronology synthesis, issue mapping, and contradiction detection.
* **Request Headers:**
  - `Authorization: Bearer <jwt_token>`
* **Request Body:**
```json
{
  "focusAreas": ["Limitation", "Contradictions", "BNS_Applicability"],
  "includeUnverifiedEvents": true,
  "forceReanalysis": false
}
```
* **Success Response (`202 Accepted`):**
```json
{
  "success": true,
  "data": {
    "reportId": "6735a123f1a2b3c4d5e6f750",
    "caseId": "6735a123f1a2b3c4d5e6f705",
    "status": "processing",
    "documentsQueued": 4,
    "estimatedTimeSeconds": 15
  },
  "message": "Case intelligence synthesis initiated"
}
```
* **Audit Action:** `CASE_INTELLIGENCE_GENERATE`

---

### 2.2 Get Active Case Intelligence Report
* **Route:** `GET /api/v1/cases/:caseId/intelligence`
* **Permission Required:** `view_research`
* **Description:** Retrieves the latest completed or partial case intelligence briefing, synthesis summary, identified contradictions, and missing items.
* **Query Parameters:**
  - `includeFullArtifact`: `Boolean` (optional, default `false`; when `true`, streams parsed object storage report)
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "report": {
      "_id": "6735a123f1a2b3c4d5e6f750",
      "caseId": "6735a123f1a2b3c4d5e6f705",
      "version": 1,
      "status": "completed",
      "summaryOverview": {
        "background": "Matter pertains to a commercial dispute arising under an EPC Concession Agreement...",
        "caseTheory": "Claimant asserts wrongful termination and seeks declaration of arbitral award invalidity...",
        "keyStrengths": [
          "Independent Engineer reports confirm 14-month handover delay by respondent",
          "Section 34 limitation compliance verified with zero delay"
        ],
        "keyVulnerabilities": [
          "Force Majeure notice dispatched 45 days after event, exceeding 30-day contractual limit"
        ],
        "recommendedNextSteps": [
          "Procure Section 63 BSA certificate for electronic communications",
          "Reconcile contradictory incident dates between Notice and Petition"
        ]
      },
      "metrics": {
        "documentsAnalyzedCount": 4,
        "timelineEventsCount": 18,
        "partiesIdentifiedCount": 6,
        "issuesIdentifiedCount": 5,
        "contradictionsCount": 2,
        "missingInformationCount": 3
      },
      "contradictionsSummary": [
        {
          "topic": "Handover Date Discrepancy",
          "description": "Agreement Schedule 2 states handover on 15.01.2021, but Legal Notice claims 15.03.2021",
          "severity": "high",
          "involvedDocumentIds": ["6735a123f1a2b3c4d5e6f707", "6735a123f1a2b3c4d5e6f712"]
        }
      ],
      "missingInformationSummary": [
        {
          "item": "Independent Engineer Interim Certificate #4",
          "significance": "Crucial to establish milestone completion prior to alleged breach",
          "recommendedAction": "Request from client or issue notice to produce under BSA"
        }
      ],
      "aiExecutionMetadata": {
        "modelUsed": "gemini-1.5-pro",
        "isFallback": false,
        "executionTimeMs": 4250
      },
      "createdAt": "2024-11-16T01:00:00.000Z",
      "updatedAt": "2024-11-16T01:00:05.000Z"
    }
  },
  "message": "Case intelligence report retrieved successfully"
}
```

---

### 2.3 Get Case Intelligence Processing Status
* **Route:** `GET /api/v1/cases/:caseId/intelligence/status`
* **Permission Required:** `view_research`
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "caseId": "6735a123f1a2b3c4d5e6f705",
    "intelligenceStatus": "completed",
    "lastAnalyzedAt": "2024-11-16T01:00:05.000Z",
    "activeReportId": "6735a123f1a2b3c4d5e6f750",
    "lastError": null
  },
  "message": "Intelligence status retrieved"
}
```

---

### 2.4 Retry Failed / Partial Synthesis
* **Route:** `POST /api/v1/cases/:caseId/intelligence/retry`
* **Permission Required:** `edit_strategy`
* **Description:** Retries case intelligence synthesis using fallback rule-based methods if previous run failed.
* **Success Response (`202 Accepted`):** Same shape as `2.1`.

---

## 3. Case Timeline & Chronology Endpoints

### 3.1 List Case Timeline Events
* **Route:** `GET /api/v1/cases/:caseId/timeline`
* **Permission Required:** `view_documents`
* **Query Parameters:**
  - `source`: `manual` | `ai_extracted` | `court_docket` | `all` (default: `all`)
  - `isVerified`: `true` | `false` | `all` (default: `all`)
  - `eventType`: `Hearing` | `Pleading Filed` | `Order Passed` | `Notice Issued` | etc.
  - `sort`: `asc` | `desc` (default: `desc` by `eventDate`)
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "timeline": [
      {
        "_id": "6735a123f1a2b3c4d5e6f760",
        "caseId": "6735a123f1a2b3c4d5e6f705",
        "eventDate": "2024-02-15T00:00:00.000Z",
        "dateCertainty": "exact",
        "title": "Sole Arbitrator Award Rendered",
        "description": "Award passed dismissing liquidated damages waiver claim.",
        "eventType": "Arbitral Award",
        "source": "ai_extracted",
        "documentId": "6735a123f1a2b3c4d5e6f707",
        "pageNumber": 12,
        "sourceExcerpt": "In conclusion, the tribunal hereby passes this award...",
        "confidence": 0.95,
        "isVerified": true,
        "verifiedBy": "6735a123f1a2b3c4d5e6f701",
        "orderSummary": "Claim dismissed with ₹5,00,000 costs.",
        "nextSteps": "Draft Section 34 petition within 90 days statutory limitation."
      }
    ]
  },
  "message": "Case timeline retrieved successfully"
}
```

---

### 3.2 Create Manual Timeline Event
* **Route:** `POST /api/v1/cases/:caseId/timeline`
* **Permission Required:** `edit_strategy`
* **Request Body:**
```json
{
  "eventDate": "2024-03-01T10:00:00.000Z",
  "title": "Client Consultation & Strategy Meeting",
  "description": "Conference held with senior counsel to finalize grounds under Section 34.",
  "eventType": "Pleading Filed",
  "orderSummary": null,
  "nextSteps": "Prepare affidavit in support"
}
```
* **Success Response (`201 Created`):** Returns newly created event with `source: "manual"`, `isVerified: true`, `confidence: 1.0`.
* **Audit Action:** `TIMELINE_EVENT_CREATE`

---

### 3.3 Verify AI-Extracted Timeline Event
* **Route:** `POST /api/v1/cases/:caseId/timeline/:eventId/verify`
* **Permission Required:** `edit_strategy`
* **Description:** An advocate marks an AI-extracted event as legally verified and accurate.
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "eventId": "6735a123f1a2b3c4d5e6f760",
    "isVerified": true,
    "verifiedBy": "6735a123f1a2b3c4d5e6f701"
  },
  "message": "Timeline event verified successfully"
}
```

---

## 4. Case Parties & Entity Endpoints

### 4.1 List Case Parties
* **Route:** `GET /api/v1/cases/:caseId/parties`
* **Permission Required:** `view_documents`
* **Query Parameters:**
  - `role`: Filter by party role (`Petitioner`, `Respondent`, `Complainant`, `Accused`, etc.)
  - `source`: `user_entered` | `ai_extracted` | `all`
  - `isVerified`: `true` | `false`
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "parties": [
      {
        "_id": "6735a123f1a2b3c4d5e6f770",
        "caseId": "6735a123f1a2b3c4d5e6f705",
        "name": "National Highways Authority of India (NHAI)",
        "role": "Respondent",
        "entityType": "Government Authority",
        "contactInfo": {
          "address": "G 5 & 6, Sector-10, Dwarka, New Delhi - 110075"
        },
        "representedBy": "Standing Counsel for NHAI",
        "allegationsOrClaims": [
          {
            "summary": "Alleged delay in site possession handover",
            "documentId": "6735a123f1a2b3c4d5e6f707",
            "pageNumber": 3,
            "isProvenFact": false
          }
        ],
        "source": "ai_extracted",
        "sourceDocumentId": "6735a123f1a2b3c4d5e6f707",
        "confidence": 0.98,
        "isVerified": true
      }
    ]
  },
  "message": "Case parties retrieved successfully"
}
```

---

### 4.2 Add Manual Case Party
* **Route:** `POST /api/v1/cases/:caseId/parties`
* **Permission Required:** `edit_strategy`
* **Request Body:**
```json
{
  "name": "Dr. Rajeshwar Sharma",
  "role": "Witness",
  "entityType": "Individual",
  "contactInfo": {
    "phone": "+91-9876543210",
    "email": "dr.sharma@example.com"
  },
  "notes": "Independent technical expert who conducted site inspection on 12.08.2022"
}
```
* **Success Response (`201 Created`):** Returns new `CaseParty` with `source: "user_entered"`, `isVerified: true`.

---

### 4.3 Update / Verify Case Party
* **Route:** `PATCH /api/v1/cases/:caseId/parties/:partyId`
* **Permission Required:** `edit_strategy`
* **Request Body:** Accepts partial updates (`name`, `role`, `entityType`, `contactInfo`, `isVerified`, `notes`).
* **Success Response (`200 OK`):** Returns updated `CaseParty`.

---

## 5. Case Issues & Statutory Provisions Endpoints

### 5.1 List Case Issues
* **Route:** `GET /api/v1/cases/:caseId/issues`
* **Permission Required:** `view_research`
* **Query Parameters:**
  - `issueCategory`: Substantive Law | Evidentiary Admissibility | Procedural Compliance | etc.
  - `status`: Framed | Contested | Conceded | Adjudicated
  - `source`: manual | ai_identified
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "issues": [
      {
        "_id": "6735a123f1a2b3c4d5e6f780",
        "caseId": "6735a123f1a2b3c4d5e6f705",
        "title": "Patent Illegality in Disregarding Force Majeure Clause",
        "description": "Whether the arbitral tribunal committed patent illegality under Section 34(2A) by ignoring Clause 12.3 of the EPC contract...",
        "issueCategory": "Substantive Law",
        "status": "Framed",
        "relatedStatutoryProvisions": [
          {
            "statute": "Arbitration and Conciliation Act, 1996",
            "section": "Section 34(2A)",
            "title": "Application for setting aside arbitral award - Patent Illegality",
            "statutoryVersion": "SPECIAL_ACT",
            "crossReference": null,
            "applicabilityRationale": "Governs statutory grounds for challenge of domestic arbitral award on grounds of patent illegality."
          }
        ],
        "supportingEvidenceItemIds": ["6735a123f1a2b3c4d5e6f708"],
        "relatedDocumentIds": ["6735a123f1a2b3c4d5e6f707"],
        "source": "ai_identified",
        "isVerified": false,
        "uncertaintyNotes": "Judicial interpretation of patent illegality requires demonstrating that the view taken was impossible."
      }
    ]
  },
  "message": "Case issues retrieved successfully"
}
```

---

### 5.2 Create Manual Case Issue
* **Route:** `POST /api/v1/cases/:caseId/issues`
* **Permission Required:** `edit_strategy`
* **Request Body:**
```json
{
  "title": "Bar of Limitation under Section 34(3)",
  "description": "Whether the petition is filed within the mandatory period of 3 months plus 30 days condonable limit.",
  "issueCategory": "Limitation & Delay",
  "status": "Framed",
  "relatedStatutoryProvisions": [
    {
      "statute": "Arbitration and Conciliation Act, 1996",
      "section": "Section 34(3)"
    }
  ]
}
```
* **Success Response (`201 Created`):** Returns new `CaseIssue` with `source: "manual"`, `isVerified: true`.

---

## 6. Unified Evidence & Document Mapping

### 6.1 Get Integrated Case Evidence Map
* **Route:** `GET /api/v1/cases/:caseId/evidence-map`
* **Permission Required:** `view_documents`
* **Description:** Aggregates the relational cross-entity graph connecting Documents $\to$ Evidence Items $\to$ Timeline Events $\to$ Case Issues.
* **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "caseId": "6735a123f1a2b3c4d5e6f705",
    "nodes": [
      { "id": "doc_1", "type": "document", "label": "EPC_Contract.pdf", "category": "Contract" },
      { "id": "ev_1", "type": "evidence", "label": "Exhibit P-1", "admissibility": "Admitted" },
      { "id": "event_1", "type": "timeline", "label": "Handover Notice 15.01.2021" },
      { "id": "issue_1", "type": "issue", "label": "Patent Illegality (Sec 34)" }
    ],
    "edges": [
      { "from": "doc_1", "to": "ev_1", "relation": "grounds_exhibit" },
      { "from": "doc_1", "to": "event_1", "relation": "source_of_date" },
      { "from": "ev_1", "to": "issue_1", "relation": "supports_issue" }
    ]
  },
  "message": "Evidence map generated successfully"
}
```
