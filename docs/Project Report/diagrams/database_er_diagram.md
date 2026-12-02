# Database ER Diagram — MongoDB (`nyaya_ai`) Core Entities & Dual-Corpus Collections

This Entity-Relationship diagram models the core normalized MongoDB collections verified in `apps/server/src/models/*.js` alongside how private resources and legal KB records link logically.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "holds hashed refresh"
    USERS ||--o{ AUDIT_LOGS : "triggers"
    USERS ||--o{ CASES : "owns"
    USERS ||--o{ CONVERSATIONS : "starts"
    USERS ||--o{ DOCUMENTS : "uploads"
    USERS ||--o{ VOICE_SESSIONS : "initiates"

    CASES ||--o{ CASE_MEMBERS : "collaborates via"
    CASES ||--o{ DOCUMENTS : "links"
    CASES ||--o{ EVIDENCE_ITEMS : "tracks"
    CASES ||--o{ TIMELINE_EVENTS : "orders"
    CASES ||--o{ CASE_PARTIES : "identifies"
    CASES ||--o{ CASE_ISSUES : "frames"
    CASES ||--o{ CASE_PRECEDENTS : "attaches"
    CASES ||--o{ CASE_INTELLIGENCE_REPORTS : "synthesizes"

    CONVERSATIONS ||--o{ MESSAGES : "contains"
    DOCUMENTS ||--o{ DOCUMENT_CHAT_SESSIONS : "grounds"
    DOCUMENT_CHAT_SESSIONS ||--o{ DOCUMENT_CHAT_MESSAGES : "contains"
    USERS ||--o{ DOCUMENT_COMPARISONS : "compares 2-5 docs"

    LEGAL_DATASETS ||--o{ SC_KNOWLEDGE_DOCUMENTS : "tracks batch PDFs"
    LEGAL_DATASETS ||--o{ INDIC_LEGAL_QA_RECORDS : "tracks QA pairs"
    LEGAL_SOURCES ||--o{ LEGAL_PROVISIONS : "contains sections"

    USERS {
        ObjectId _id PK
        string email UK
        string passwordHash
        string role
        boolean isActive
    }
    SESSIONS {
        ObjectId _id PK
        ObjectId userId FK
        string refreshTokenHash
        date expiresAt
    }
    CASES {
        ObjectId _id PK
        ObjectId ownerId FK
        string title
        string status
        string practiceArea
    }
    DOCUMENTS {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId caseId FK
        string storageKey
        string sha256Checksum
        string processingStatus
    }
    SC_KNOWLEDGE_DOCUMENTS {
        ObjectId _id PK
        string internalDocumentId UK
        string corpusId
        string licenseStatus
        boolean commercialUseAllowed
        string extractionMethod
    }
    VOICE_SESSIONS {
        ObjectId _id PK
        string sessionId UK
        ObjectId userId FK
        ObjectId caseId FK
        string language
        string status
    }
```

## Schema Normalization & Indexing Notes
- **25 Active Collections**: In addition to the entities highlighted above, `nyaya_ai` includes `notifications` and `judgments`.
- **Zero Embedded Binaries**: `DOCUMENTS` stores `storageKey` and `sha256Checksum` rather than file buffers.
- **Dual-Corpus Fields**: `LEGAL_DATASETS`, `SC_KNOWLEDGE_DOCUMENTS`, and `INDIC_LEGAL_QA_RECORDS` record `corpusId`, `licenseStatus`, `commercialUseAllowed`, and `permissionEvidenceRef`.
