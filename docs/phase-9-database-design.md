# NyayaAI — Phase 9 Database Design Specification
## Case Intelligence Data Models, Schemas & Relationship Matrix

> **STATUS: DATABASE DESIGN & SCHEMA SPECIFICATION (LOCKED)**  
> **DATABASE: MongoDB 7+ `nyaya_ai` | OBJECT STORAGE: Private S3 / MinIO / Local Disk**  
> **GOVERNANCE: Strict Non-Destructive Extension, Normalized Entities & Zero Binary Blobs**

---

## 1. Database Governance & Architecture Principles

1. **Non-Destructive Extension:** Existing Phase 1–8 collections (`cases`, `case_members`, `documents`, `evidence_items`, `timeline_events`, `audit_logs`) maintain 100% backward compatibility. No existing fields are dropped or renamed.
2. **Normalized Multi-Entity Architecture:** In strict compliance with ADR 003 and Section 2 of `AGENTS.md`, `cases` never embeds unbounded arrays of events, parties, or issues. Each domain concept is modeled as an independently queryable collection referencing `caseId` with compound indexes.
3. **Zero Binary Blobs & Private Storage Partitioning:** Exhaustive AI synthesis reports (multi-document cross-analyses, comprehensive gap matrices, full markdown briefings) are stored in Private Object Storage at `.case-intelligence.json`. MongoDB stores metadata, high-level summaries, metric counters, and status.
4. **Strict Temporal & Statutory Rigor:** Legal issues and statutory references must track statutory versioning (e.g. `IPC 1860` vs `BNS 2023`, `CrPC 1973` vs `BNSS 2023`, `IEA 1872` vs `BSA 2023`).

---

## 2. Existing Collections Reused & Extended

### 2.1 Collection #5: `cases` (Non-Breaking Extension)
Existing core litigation matter dossier. Reused as the root anchor entity.

#### Extended Fields (Safe defaults, non-breaking):
```javascript
// Additions to caseSchema in apps/server/src/models/Case.js
{
  // Existing fields: ownerId, caseRefNumber, title, court, caseType, status,
  // clientName, opposingParty, judgeName, nextHearingDate, description, isArchived, timestamps

  // Phase 9 Safe Additions:
  intelligenceStatus: {
    type: String,
    enum: ['not_generated', 'pending', 'processing', 'completed', 'partial', 'failed'],
    default: 'not_generated',
    index: true,
  },
  lastAnalyzedAt: {
    type: Date,
    default: null,
  },
  activeIntelligenceReportId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CaseIntelligenceReport',
    default: null,
  },
}
```
- **Indexes:**
  - `{ ownerId: 1, isArchived: 1 }` (Existing)
  - `{ caseRefNumber: 1 }` (Existing unique)
  - `{ status: 1 }` (Existing)
  - `{ nextHearingDate: 1 }` (Existing)
  - `{ intelligenceStatus: 1 }` (New index for dashboard filtering)

---

### 2.2 Collection #9: `timeline_events` (Extended for Evidentiary Grounding)
The existing `timeline_events` schema captures procedural court dates. For Case Intelligence, it is extended to support AI-extracted events with source grounding and verification tracking.

#### Extended Fields:
```javascript
// Extensions to timelineEventSchema in apps/server/src/models/TimelineEvent.js
{
  // Existing fields: caseId, eventDate, title, description, eventType, orderSummary, nextSteps, createdAt

  // Phase 9 Evidentiary & Provenance Extensions:
  source: {
    type: String,
    enum: ['manual', 'ai_extracted', 'court_docket'],
    default: 'manual',
    required: true,
    index: true,
  },
  documentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document',
    default: null,
    index: true,
  },
  pageNumber: {
    type: Number,
    default: null,
    min: 1,
  },
  sourceExcerpt: {
    type: String,
    maxlength: 1000,
    trim: true,
    default: null,
  },
  confidence: {
    type: Number,
    min: 0.0,
    max: 1.0,
    default: 1.0, // Manual entries have 1.0 confidence
  },
  isVerified: {
    type: Boolean,
    default: false, // True once an advocate confirms or manually enters
    index: true,
  },
  verifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  dateCertainty: {
    type: String,
    enum: ['exact', 'approximate', 'uncertain', 'range'],
    default: 'exact',
  },
  dateRangeEnd: {
    type: Date,
    default: null,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
}
```
- **Indexes:**
  - `{ caseId: 1, eventDate: -1 }` (Existing)
  - `{ caseId: 1, source: 1 }` (New)
  - `{ caseId: 1, isVerified: 1 }` (New)
  - `{ documentId: 1 }` (New)

---

## 3. New Case Intelligence Collections

### 3.1 Collection #26: `case_parties`
- **Purpose:** Catalogs all identified individuals, corporate entities, state instrumentalities, and advocates involved in the matter.
- **Collection Name:** `case_parties`
- **Mongoose Schema:**
```javascript
const casePartySchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Party name is required'],
      maxlength: [200, 'Party name cannot exceed 200 characters'],
      trim: true,
    },
    role: {
      type: String,
      required: [true, 'Party role is required'],
      enum: {
        values: [
          'Petitioner',
          'Respondent',
          'Complainant',
          'Accused',
          'Informant',
          'Witness',
          'Advocate',
          'Investigating Officer',
          'Victim',
          'Co-Accused',
          'Applicant',
          'Intervenor',
          'Arbitrator',
          'Other',
        ],
        message: '{VALUE} is not an authorized legal party role',
      },
      index: true,
    },
    entityType: {
      type: String,
      enum: [
        'Individual',
        'Private Corporation',
        'Government Authority',
        'Police / Law Enforcement',
        'Financial Institution',
        'Trust / Society',
        'Unknown',
      ],
      default: 'Individual',
    },
    contactInfo: {
      phone: { type: String, trim: true, default: null },
      email: { type: String, trim: true, lowercase: true, default: null },
      address: { type: String, trim: true, default: null },
    },
    representedBy: {
      type: String,
      maxlength: 200,
      trim: true,
      default: null, // Counsel name
    },
    allegationsOrClaims: [
      {
        summary: { type: String, maxlength: 500, required: true },
        documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
        pageNumber: { type: Number, default: null },
        isProvenFact: { type: Boolean, default: false, immutable: true }, // Presumption of innocence
      },
    ],
    source: {
      type: String,
      enum: ['user_entered', 'ai_extracted'],
      default: 'user_entered',
      required: true,
      index: true,
    },
    sourceDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    sourceExcerpt: {
      type: String,
      maxlength: 500,
      default: null,
    },
    confidence: {
      type: Number,
      min: 0.0,
      max: 1.0,
      default: 1.0,
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    notes: {
      type: String,
      maxlength: 1000,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'case_parties',
  }
);

// Indexes
casePartySchema.index({ caseId: 1, role: 1 });
casePartySchema.index({ caseId: 1, name: 1 });
casePartySchema.index({ caseId: 1, source: 1 });
```

---

### 3.2 Collection #27: `case_issues`
- **Purpose:** Tracks legal, factual, procedural, and evidentiary issues identified in the litigation matter.
- **Collection Name:** `case_issues`
- **Mongoose Schema:**
```javascript
const caseIssueSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Issue title is required'],
      maxlength: [250, 'Issue title cannot exceed 250 characters'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Issue description is required'],
      maxlength: [2000, 'Issue description cannot exceed 2000 characters'],
      trim: true,
    },
    issueCategory: {
      type: String,
      required: true,
      enum: {
        values: [
          'Substantive Law',
          'Evidentiary Admissibility',
          'Procedural Compliance',
          'Jurisdiction & Forum',
          'Limitation & Delay',
          'Constitutional Validity',
          'Damages & Compensation',
          'Interim Relief / Injunction',
          'Other',
        ],
        message: '{VALUE} is not a valid legal issue category',
      },
      index: true,
    },
    status: {
      type: String,
      enum: ['Framed', 'Contested', 'Conceded', 'Adjudicated', 'Dropped'],
      default: 'Framed',
      index: true,
    },
    relatedStatutoryProvisions: [
      {
        statute: { type: String, required: true }, // e.g., 'Bharatiya Nyaya Sanhita, 2023' or 'Indian Penal Code, 1860'
        section: { type: String, required: true }, // e.g., 'Section 316' or 'Section 420'
        title: { type: String, default: null },
        statutoryVersion: {
          type: String,
          enum: ['MODERN_CODE', 'COLONIAL_CODE', 'SPECIAL_ACT', 'UNKNOWN'],
          default: 'MODERN_CODE',
        },
        crossReference: { type: String, default: null }, // e.g., 'Corresponding Section 420 IPC'
        applicabilityRationale: { type: String, maxlength: 500, default: null },
      },
    ],
    supportingEvidenceItemIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'EvidenceItem',
      },
    ],
    relatedDocumentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document',
      },
    ],
    supportingFacts: [
      {
        fact: { type: String, required: true },
        sourceType: {
          type: String,
          enum: ['pleading', 'document_record', 'witness_statement', 'court_order', 'ai_observation'],
          required: true,
        },
        documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', default: null },
        pageNumber: { type: Number, default: null },
        excerpt: { type: String, maxlength: 400, default: null },
      },
    ],
    uncertaintyNotes: {
      type: String,
      maxlength: 1000,
      default: null,
    },
    source: {
      type: String,
      enum: ['manual', 'ai_identified'],
      default: 'manual',
      required: true,
      index: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'case_issues',
  }
);

// Indexes
caseIssueSchema.index({ caseId: 1, issueCategory: 1 });
caseIssueSchema.index({ caseId: 1, status: 1 });
caseIssueSchema.index({ caseId: 1, source: 1 });
```

---

### 3.3 Collection #28: `case_intelligence_reports`
- **Purpose:** Tracks versions, generation metrics, and object storage pointers for complete case synthesis reports.
- **Collection Name:** `case_intelligence_reports`
- **Mongoose Schema:**
```javascript
const caseIntelligenceReportSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner reference is required'],
      index: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
      default: 'pending',
      index: true,
    },
    storageKey: {
      type: String,
      required: [true, 'Object storage key is required'],
      trim: true,
    },
    summaryOverview: {
      background: { type: String, maxlength: 3000, default: null },
      caseTheory: { type: String, maxlength: 2000, default: null },
      keyStrengths: [{ type: String, maxlength: 500 }],
      keyVulnerabilities: [{ type: String, maxlength: 500 }],
      recommendedNextSteps: [{ type: String, maxlength: 500 }],
    },
    metrics: {
      documentsAnalyzedCount: { type: Number, default: 0 },
      timelineEventsCount: { type: Number, default: 0 },
      partiesIdentifiedCount: { type: Number, default: 0 },
      issuesIdentifiedCount: { type: Number, default: 0 },
      contradictionsCount: { type: Number, default: 0 },
      missingInformationCount: { type: Number, default: 0 },
    },
    contradictionsSummary: [
      {
        topic: { type: String, required: true },
        description: { type: String, required: true },
        severity: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
        involvedDocumentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Document' }],
      },
    ],
    missingInformationSummary: [
      {
        item: { type: String, required: true },
        significance: { type: String, required: true },
        recommendedAction: { type: String, default: null },
      },
    ],
    aiExecutionMetadata: {
      modelUsed: { type: String, default: null },
      isFallback: { type: Boolean, default: false },
      executionTimeMs: { type: Number, default: null },
      promptTokens: { type: Number, default: null },
      completionTokens: { type: Number, default: null },
    },
    lastError: {
      code: { type: String, default: null },
      message: { type: String, default: null },
    },
  },
  {
    timestamps: true,
    collection: 'case_intelligence_reports',
  }
);

// Indexes
caseIntelligenceReportSchema.index({ caseId: 1, version: -1 });
caseIntelligenceReportSchema.index({ caseId: 1, status: 1 });
caseIntelligenceReportSchema.index({ ownerId: 1, createdAt: -1 });
```

---

## 4. Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ cases : "owns"
    users ||--o{ case_members : "collaborates as"
    cases ||--o{ case_members : "has members"
    cases ||--o{ documents : "contains"
    cases ||--o{ evidence_items : "catalogs"
    cases ||--o{ timeline_events : "tracks milestones"
    cases ||--o{ case_parties : "involves"
    cases ||--o{ case_issues : "frames"
    cases ||--o{ case_intelligence_reports : "generates"
    documents ||--o{ evidence_items : "grounds"
    documents ||--o{ timeline_events : "grounds"
    documents ||--o{ case_parties : "identifies"
    documents ||--o{ case_issues : "substantiates"
    evidence_items ||--o{ case_issues : "supports"

    cases {
        ObjectId _id PK
        ObjectId ownerId FK
        string caseRefNumber
        string title
        string court
        string status
        string intelligenceStatus
        ObjectId activeIntelligenceReportId FK
    }

    case_parties {
        ObjectId _id PK
        ObjectId caseId FK
        string name
        string role
        string entityType
        string source
        ObjectId sourceDocumentId FK
        boolean isVerified
    }

    timeline_events {
        ObjectId _id PK
        ObjectId caseId FK
        date eventDate
        string title
        string source
        ObjectId documentId FK
        boolean isVerified
    }

    case_issues {
        ObjectId _id PK
        ObjectId caseId FK
        string title
        string issueCategory
        string status
        string source
        boolean isVerified
    }

    case_intelligence_reports {
        ObjectId _id PK
        ObjectId caseId FK
        ObjectId ownerId FK
        number version
        string status
        string storageKey
    }
```

---

## 5. Deletion, Invalidation & Cascading Lifecycle

1. **Case Archival / Deletion (`archiveCase`):**
   - Setting `isArchived: true` on `cases` retains all related data (`case_parties`, `case_issues`, `timeline_events`, `case_intelligence_reports`) in an immutable read-only state.
   - If hard delete is ever authorized by Admin, a controlled cascade purges related records and deletes S3 storage keys under `user-cases/{userId}/{caseId}/`.
2. **Document Deletion (`deleteDocument` in Phase 8):**
   - If a document attached to a case is deleted:
     - `timeline_events` referencing `documentId` keep the historical event but set `documentId: null` and prepend `"[Document Deleted]"` to the citation.
     - `case_parties` referencing `sourceDocumentId` retain party data with `sourceDocumentId: null`.
     - `case_issues` remove the deleted `documentId` from `relatedDocumentIds`.
     - Active `case_intelligence_reports` transition to `status: "partial"` with `lastError: "One or more source documents were deleted"`.
3. **Intelligence Invalidation on New Document Upload:**
   - When a new document is uploaded to an analyzed case, `caseDoc.intelligenceStatus` transitions from `'completed'` to `'partial'` with notification that new evidence is available for re-analysis.

---

## 6. Step 2 Implementation & Verification Summary

### 6.1 Implemented Models and File Locations
- **`CaseParty` (Collection #26):** Implemented in [apps/server/src/models/CaseParty.js](file:///d:/NyayaAI/apps/server/src/models/CaseParty.js).
  - Dynamic verification default: `isVerified: function() { return this.source === 'user_entered' || this.source === 'manual'; }`.
  - Immutable presumption of innocence on claims: `isProvenFact: false`.
  - Cross-case pre-save hook rejecting foreign `sourceDocumentId` and claim documents.
- **`CaseIssue` (Collection #27):** Implemented in [apps/server/src/models/CaseIssue.js](file:///d:/NyayaAI/apps/server/src/models/CaseIssue.js).
  - Dynamic verification default: `isVerified: function() { return this.source === 'manual'; }`.
  - Statutory era versioning (`MODERN_CODE`, `COLONIAL_CODE`, `SPECIAL_ACT`, `UNKNOWN`).
  - Cross-case pre-save hook validating `relatedPartyIds`, `relatedEvidenceIds`, and `relatedDocumentIds`.
- **`CaseIntelligenceReport` (Collection #28):** Implemented in [apps/server/src/models/CaseIntelligenceReport.js](file:///d:/NyayaAI/apps/server/src/models/CaseIntelligenceReport.js).
  - Strict generation modes (`gemini`, `deterministic_fallback`, `hybrid`).
  - Automatic `completedAt` population and fallback flag synchronization.
  - Cross-case pre-save validation for `sourceDocumentIds`.
- **`Case` (Collection #5 Extended):** Updated in [apps/server/src/models/Case.js](file:///d:/NyayaAI/apps/server/src/models/Case.js).
  - Non-breaking fields: `intelligenceStatus` (default: `'not_generated'`), `lastAnalyzedAt`, `activeIntelligenceReportId`.
- **`TimelineEvent` (Collection #9 Extended):** Updated in [apps/server/src/models/TimelineEvent.js](file:///d:/NyayaAI/apps/server/src/models/TimelineEvent.js).
  - Provenance fields: `source`, `documentId`, `pageNumber`, `sourceExcerpt`, `confidence`, `isVerified`, `dateCertainty`.
  - Dynamic default setting `isVerified: false` for AI-extracted events and `true` for manual events.
  - Cross-case pre-save validation for `documentId`.

### 6.2 Automated Test Verification
- Test file: [apps/server/tests/case-models.test.js](file:///d:/NyayaAI/apps/server/tests/case-models.test.js).
- Total tests: 25.
- Passed: **25 / 25**.
- Failed / Skipped: **0 / 0**.

