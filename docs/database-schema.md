# NyayaAI – Database Schema Specification & Storage Architecture (LOCKED)

> **Document Status: PERMANENT DATABASE SPECIFICATION**  
> **Primary Database:** MongoDB (`nyaya_ai`) &bull; **Vector Database:** Qdrant &bull; **Storage:** S3-Compatible Private Store  
> **Total MongoDB Collections:** 25 &bull; **Qdrant Vector Collections:** 3

---

## 1. MongoDB Database Overview (`nyaya_ai`)

The database design follows strict **normalization and single-responsibility principles**:
- **Normalized Relationships**: To prevent MongoDB's 16MB document limit from being reached, cases do **not** embed unbounded arrays of documents, messages, evidence, or timeline events. Each entity exists in its dedicated collection with an indexed `caseId` / `userId` reference.
- **Auditing & Timestamps**: `createdAt` and `updatedAt` are enforced across all primary collections using `{ timestamps: true }`.
- **Security Primitives**:
  - User emails are normalized (`lowercase: true`, `trim: true`) and protected by a unique index.
  - Refresh tokens are cryptographically hashed (SHA-256) before storage in `sessions`.
  - Session documents feature automatic TTL expiration (`expiresAt`).

---

## 2. Collection Inventory by Category

| Category | Collection Name | Purpose |
|---|---|---|
| **A. User & Access Management** | `users` | Core user identity, credentials, roles, and professional legal credentials. |
| | `sessions` | Active authentication sessions, hashed refresh tokens, and device telemetry. |
| | `notifications` | System alerts, hearing reminders, and background processing notifications. |
| | `audit_logs` | Immutable audit trail for security, authentication, and data modification events. |
| **B. Case & Document Management** | `cases` | Litigation dossiers, docket numbers, court affiliations, and case metadata. |
| | `case_members` | Multi-user case collaboration matrix for advocate teams and paralegals. |
| | `documents` | Metadata, storage keys, and processing status for uploaded legal files. |
| | `evidence_items` | Case exhibits, evidentiary status, and Bharatiya Sakshya Adhiniyam compliance. |
| | `timeline_events` | Chronological hearing milestones and procedural court order logs. |
| **C. AI & Chat Intelligence** | `conversations` | Grouping metadata for legal research chats and query sessions. |
| | `messages` | Verbatim chat exchanges, AI statutory takeaways, and citations. |
| | `analysis_runs` | Structured extraction runs, contract risk reports, and party matrices. |
| | `research_queries` | Telemetry logs of user precedent research queries and search performance. |
| | `saved_references` | Bookmarked statutory sections, case citations, and reference snippets. |
| **D. Legal Knowledge Metadata** | `legal_sources` | Provenance records for Acts, gazettes, rules, and court judgment registries. |
| | `legal_provisions` | Canonical sections, temporal validity (`effectiveFrom`/`To`), and amendments. |
| | `judgments` | Normalized Supreme Court & High Court judgments with neutral citations. |
| **E. Advanced Features** | `drafts` | AI-generated legal notices, complaints, affidavits, and bail petitions. |
| | `courtroom_sessions` | Educational moot courtroom state, scenario settings, and timer logs. |
| | `courtroom_messages` | Verbatim submissions from judicial bench, prosecution, and defence counsel. |
| **F. Academy & Education** | `academy_subjects` | Core curriculum areas (Constitutional Law, BNS 2023, BNSS 2023, CPC). |
| | `lessons` | Modular study units, landmark case summaries, and learning objectives. |
| | `quizzes` | Question banks for Judicial Services Preliminary exams and mock tests. |
| | `quiz_attempts` | Student test submissions, selected answers, scores, and accuracy metrics. |
| | `student_progress` | Aggregated subject completion rates, study streaks, and rank metrics. |

---

## 3. Comprehensive Collection Schemas

---

### Category A: User & Access Management

#### 1. `users`
- **Purpose**: Master identity record for Indian citizens, law students, advocates, and administrators.
- **Fields**:
  - `_id`: `ObjectId` (Auto-generated)
  - `fullName`: `String` (Required, trim, max 100 chars)
  - `email`: `String` (Required, unique, lowercase, trim)
  - `passwordHash`: `String` (Required, bcrypt hash)
  - `role`: `String` (Required, enum: `['Citizen', 'Law Student', 'Lawyer', 'Admin']`, default: `'Citizen'`)
  - `enrollmentNumber`: `String` (Optional, trim; e.g. `'D/1482/2016'`; applicable to Lawyers)
  - `barCouncil`: `String` (Optional, trim; e.g. `'Bar Council of Delhi'`)
  - `courtAffiliations`: `[String]` (Optional; e.g. `['Supreme Court of India', 'High Court of Delhi']`)
  - `institutionName`: `String` (Optional, trim; applicable to Law Students)
  - `phoneNumber`: `String` (Optional, trim)
  - `preferredLanguage`: `String` (Required, enum: `['en', 'hi', 'mr']`, default: `'en'`)
  - `isActive`: `Boolean` (Required, default: `true`)
  - `isVerified`: `Boolean` (Required, default: `false`)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ email: 1 }` (Unique)
  - `{ role: 1 }`
  - `{ enrollmentNumber: 1 }` (Sparse)
- **Access Control**: Users can read/update their own profile; Admins have read/write across all users.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f701",
  "fullName": "Adv. Rajeshwar Sharma",
  "email": "r.sharma@delhibar.org.in",
  "passwordHash": "$2b$12$e8YkZ...",
  "role": "Lawyer",
  "enrollmentNumber": "D/1482/2016",
  "barCouncil": "Bar Council of Delhi",
  "courtAffiliations": ["High Court of Delhi", "Supreme Court of India"],
  "phoneNumber": "+919811243210",
  "preferredLanguage": "en",
  "isActive": true,
  "isVerified": true,
  "createdAt": "2024-01-15T10:00:00.000Z",
  "updatedAt": "2024-11-14T02:00:00.000Z"
}
```

---

#### 2. `sessions`
- **Purpose**: Persistent authentication session tracking with cryptographically hashed refresh tokens and TTL eviction.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `refreshTokenHash`: `String` (Required, SHA-256 hash of refresh token; NEVER plaintext)
  - `userAgent`: `String` (Optional)
  - `ipAddress`: `String` (Optional)
  - `expiresAt`: `Date` (Required; TTL target date, typically 30 days)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1 }`
  - `{ refreshTokenHash: 1 }`
  - `{ expiresAt: 1 }` with `{ expireAfterSeconds: 0 }` (Automatic MongoDB document eviction upon expiration)
- **Access Control**: Internal backend access only; users can revoke their own sessions via `/api/v1/auth/logout`.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f702",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "refreshTokenHash": "4f9d8a32b6e17c09f3e4...",
  "userAgent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
  "ipAddress": "122.161.42.18",
  "expiresAt": "2024-12-14T10:00:00.000Z",
  "createdAt": "2024-11-14T10:00:00.000Z",
  "updatedAt": "2024-11-14T10:00:00.000Z"
}
```

---

#### 3. `notifications`
- **Purpose**: In-app notifications for court hearing alerts, document analysis completion, and collaborator invites.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `title`: `String` (Required, max 120 chars)
  - `message`: `String` (Required, max 500 chars)
  - `type`: `String` (Required, enum: `['hearing_alert', 'document_ready', 'case_invite', 'system_notice']`)
  - `referenceType`: `String` (Optional, enum: `['case', 'document', 'draft']`)
  - `referenceId`: `ObjectId` (Optional)
  - `isRead`: `Boolean` (Required, default: `false`)
  - `readAt`: `Date` (Optional)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, isRead: 1, createdAt: -1 }`
- **Access Control**: Users can only access their own notifications.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f703",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "title": "Hearing Notice: Sharma Infratech v. NHAI",
  "message": "Final arguments listed for tomorrow in High Court Courtroom No. 4.",
  "type": "hearing_alert",
  "referenceType": "case",
  "referenceId": "6735a123f1a2b3c4d5e6f705",
  "isRead": false,
  "createdAt": "2024-11-14T08:30:00.000Z"
}
```

---

#### 4. `audit_logs`
- **Purpose**: Tamper-evident operational audit trail for compliance, role transitions, document access, and case deletions.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Optional, ref: `'users'`; null for unauthenticated events)
  - `action`: `String` (Required; e.g. `'AUTH_LOGIN'`, `'DOCUMENT_DELETE'`, `'CASE_SHARE'`, `'ADMIN_ROLE_CHANGE'`)
  - `resourceType`: `String` (Required; e.g. `'user'`, `'case'`, `'document'`, `'session'`)
  - `resourceId`: `String` (Optional)
  - `ipAddress`: `String` (Required)
  - `userAgent`: `String` (Optional)
  - `metadata`: `Object` (Optional; contextual payload diffs or status codes)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ action: 1, createdAt: -1 }`
  - `{ userId: 1, createdAt: -1 }`
- **Access Control**: Strictly append-only. Read access restricted exclusively to `Admin` users.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f704",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "action": "DOCUMENT_ANALYZE",
  "resourceType": "document",
  "resourceId": "6735a123f1a2b3c4d5e6f707",
  "ipAddress": "122.161.42.18",
  "userAgent": "Mozilla/5.0 ...",
  "metadata": { "fileName": "Commercial_Lease.pdf", "durationMs": 4200 },
  "createdAt": "2024-11-14T09:15:00.000Z"
}
```

---

### Category B: Case & Document Management

#### 5. `cases`
- **Purpose**: Root litigation matter dossier representing a court case, arbitration, or client advisory file.
- **Fields**:
  - `_id`: `ObjectId`
  - `ownerId`: `ObjectId` (Required, ref: `'users'`)
  - `caseRefNumber`: `String` (Required, unique, uppercase, trim; e.g. `'NY-2024-DEL-0842'`)
  - `title`: `String` (Required, max 200 chars)
  - `court`: `String` (Required; e.g. `'High Court of Delhi'`)
  - `caseType`: `String` (Required, enum: `['Civil', 'Criminal', 'Commercial Arbitration', 'Writ Petition', 'Consumer Dispute', 'Family/Matrimonial', 'Advisory']`)
  - `status`: `String` (Required, enum: `['Active', 'In Hearing', 'Reserved for Orders', 'Disposed', 'Draft']`, default: `'Active'`)
  - `clientName`: `String` (Required, max 120 chars)
  - `opposingParty`: `String` (Required, max 120 chars)
  - `judgeName`: `String` (Optional, max 120 chars)
  - `nextHearingDate`: `Date` (Optional)
  - `description`: `String` (Optional, max 2000 chars)
  - `isArchived`: `Boolean` (Required, default: `false`)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ caseRefNumber: 1 }` (Unique)
  - `{ ownerId: 1, isArchived: 1 }`
  - `{ status: 1 }`
  - `{ nextHearingDate: 1 }`
- **Access Control**: Owner has full control; collaborators access via `case_members`.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f705",
  "ownerId": "6735a123f1a2b3c4d5e6f701",
  "caseRefNumber": "NY-2024-DEL-0842",
  "title": "Sharma Infratech Pvt Ltd v. National Highways Authority of India",
  "court": "High Court of Delhi (Commercial Division)",
  "caseType": "Commercial Arbitration",
  "status": "In Hearing",
  "clientName": "Sharma Infratech Pvt Ltd",
  "opposingParty": "National Highways Authority of India (NHAI)",
  "judgeName": "Hon'ble Mr. Justice Sanjeev Sachdeva",
  "nextHearingDate": "2024-11-28T10:30:00.000Z",
  "description": "Petition under Section 34 of Arbitration Act against award dated 15.02.2024.",
  "isArchived": false,
  "createdAt": "2024-05-12T09:00:00.000Z",
  "updatedAt": "2024-11-14T02:00:00.000Z"
}
```

---

#### 6. `case_members`
- **Purpose**: Enables multi-advocate firm collaboration, assigning roles and permissions per case.
- **Fields**:
  - `_id`: `ObjectId`
  - `caseId`: `ObjectId` (Required, ref: `'cases'`)
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `role`: `String` (Required, enum: `['lead_counsel', 'associate', 'paralegal', 'viewer']`, default: `'associate'`)
  - `permissions`: `[String]` (Required, default: `['view_documents', 'view_research']`; options: `['manage_documents', 'edit_strategy', 'manage_evidence', 'invite_members']`)
  - `invitedBy`: `ObjectId` (Required, ref: `'users'`)
  - `status`: `String` (Required, enum: `['Pending', 'Accepted', 'Declined', 'Revoked']`, default: `'Accepted'`)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ caseId: 1, userId: 1 }` (Unique compound index)
  - `{ userId: 1, status: 1 }`
- **Access Control**: Case owner can invite, update, or revoke members; members can view/edit based on granted permissions.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f706",
  "caseId": "6735a123f1a2b3c4d5e6f705",
  "userId": "6735a123f1a2b3c4d5e6f708",
  "role": "associate",
  "permissions": ["view_documents", "manage_documents", "edit_strategy"],
  "invitedBy": "6735a123f1a2b3c4d5e6f701",
  "status": "Accepted",
  "createdAt": "2024-06-01T11:00:00.000Z",
  "updatedAt": "2024-06-01T11:00:00.000Z"
}
```

---

#### 7. `documents`
- **Purpose**: Stores metadata, object storage keys, and processing status for files associated with cases.
- **Fields**:
  - `_id`: `ObjectId`
  - `caseId`: `ObjectId` (Required, ref: `'cases'`)
  - `ownerId`: `ObjectId` (Required, ref: `'users'`)
  - `fileName`: `String` (Required, max 255 chars)
  - `fileSizeBytes`: `Number` (Required, max 26214400 [25MB])
  - `mimeType`: `String` (Required, enum: `['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword']`)
  - `storageKey`: `String` (Required, unique; e.g. `'user-documents/usr_1/case_1/doc_1/Agreement.pdf'`)
  - `pageCount`: `Number` (Optional, default: 0)
  - `sha256Hash`: `String` (Required, 64 hex chars)
  - `status`: `String` (Required, enum: `['uploading', 'uploaded', 'processing', 'analyzed', 'failed']`, default: `'uploading'`)
  - `errorMessage`: `String` (Optional)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ caseId: 1, status: 1 }`
  - `{ ownerId: 1, createdAt: -1 }`
  - `{ storageKey: 1 }` (Unique)
- **Access Control**: Case owner or authorized members with `'view_documents'` permission.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f707",
  "caseId": "6735a123f1a2b3c4d5e6f705",
  "ownerId": "6735a123f1a2b3c4d5e6f701",
  "fileName": "Commercial_Lease_Agreement_Sector62.pdf",
  "fileSizeBytes": 3565120,
  "mimeType": "application/pdf",
  "storageKey": "user-documents/usr_001/case_001/doc_001/Commercial_Lease.pdf",
  "pageCount": 18,
  "sha256Hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "status": "analyzed",
  "createdAt": "2024-11-12T14:40:00.000Z",
  "updatedAt": "2024-11-12T14:42:00.000Z"
}
```

---

#### 8. `evidence_items`
- **Purpose**: Catalogs court exhibits, admissibility status under Bharatiya Sakshya Adhiniyam, 2023, and electronic certificate records.
- **Fields**:
  - `_id`: `ObjectId`
  - `caseId`: `ObjectId` (Required, ref: `'cases'`)
  - `documentId`: `ObjectId` (Optional, ref: `'documents'`)
  - `exhibitNumber`: `String` (Required; e.g. `'Exhibit P-1'`, `'Annexure A-4'`)
  - `title`: `String` (Required, max 200 chars)
  - `evidenceType`: `String` (Required, enum: `['Contract', 'Site Record', 'Expert Report', 'Electronic Record', 'Government Circular', 'Affidavit', 'Witness Statement']`)
  - `admissibilityStatus`: `String` (Required, enum: `['Admitted', 'Contested', 'Judicially Noticed', 'Pending Verification', 'Inadmissible']`, default: `'Pending Verification'`)
  - `bsaCertificateRequired`: `Boolean` (Required, default: `false`; Sec 63 BSA certificate for electronic evidence)
  - `bsaCertificatePresent`: `Boolean` (Required, default: `false`)
  - `custodyLocation`: `String` (Optional, max 200 chars)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ caseId: 1, exhibitNumber: 1 }`
  - `{ caseId: 1, admissibilityStatus: 1 }`
- **Access Control**: Authorized case collaborators.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f708",
  "caseId": "6735a123f1a2b3c4d5e6f705",
  "documentId": "6735a123f1a2b3c4d5e6f707",
  "exhibitNumber": "Exhibit P-1",
  "title": "Original EPC Concession Agreement dated 12.04.2021",
  "evidenceType": "Contract",
  "admissibilityStatus": "Admitted",
  "bsaCertificateRequired": false,
  "bsaCertificatePresent": false,
  "createdAt": "2024-05-15T10:00:00.000Z",
  "updatedAt": "2024-05-15T10:00:00.000Z"
}
```

---

#### 9. `timeline_events`
- **Purpose**: Chronological milestones, order sheets, and procedural occurrences within a legal matter.
- **Fields**:
  - `_id`: `ObjectId`
  - `caseId`: `ObjectId` (Required, ref: `'cases'`)
  - `eventDate`: `Date` (Required)
  - `title`: `String` (Required, max 150 chars)
  - `description`: `String` (Required, max 1000 chars)
  - `eventType`: `String` (Required, enum: `['Hearing', 'Pleading Filed', 'Order Passed', 'Notice Issued', 'Arbitral Award', 'Limitation Deadline']`)
  - `orderSummary`: `String` (Optional, max 500 chars)
  - `nextSteps`: `String` (Optional, max 500 chars)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ caseId: 1, eventDate: -1 }`
- **Access Control**: Authorized case collaborators.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f709",
  "caseId": "6735a123f1a2b3c4d5e6f705",
  "eventDate": "2024-02-15T00:00:00.000Z",
  "title": "Sole Arbitrator Award Rendered",
  "description": "Award passed dismissing claims 1 and 2 on liquidated damages clause waiver.",
  "eventType": "Arbitral Award",
  "orderSummary": "Claim dismissed with ₹5,00,000 costs awarded against claimant.",
  "nextSteps": "Draft Section 34 petition within 90 days statutory limitation.",
  "createdAt": "2024-05-12T09:10:00.000Z"
}
```

---

### Category C: AI & Chat Intelligence

#### 10. `conversations`
- **Purpose**: Groups iterative exchanges within an AI legal research dialogue.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `caseId`: `ObjectId` (Optional, ref: `'cases'`; set when chat is linked to a case)
  - `title`: `String` (Required, max 150 chars, default: `'New Legal Inquiry'`)
  - `category`: `String` (Required, enum: `['General', 'Criminal BNS', 'Constitutional', 'Commercial', 'Civil Procedure', 'Drafting']`, default: `'General'`)
  - `isPinned`: `Boolean` (Required, default: `false`)
  - `lastMessageAt`: `Date` (Required, default: Date.now)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, lastMessageAt: -1 }`
  - `{ caseId: 1 }` (Sparse)
- **Access Control**: Private to the creating user.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f710",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "caseId": null,
  "title": "BNS Section 103 vs IPC Section 302 Analysis",
  "category": "Criminal BNS",
  "isPinned": true,
  "lastMessageAt": "2024-11-14T02:30:00.000Z",
  "createdAt": "2024-11-14T02:00:00.000Z",
  "updatedAt": "2024-11-14T02:30:00.000Z"
}
```

---

#### 11. `messages`
- **Purpose**: Individual chat message within a legal conversation, storing text, key points, sections, and citations.
- **Fields**:
  - `_id`: `ObjectId`
  - `conversationId`: `ObjectId` (Required, ref: `'conversations'`)
  - `sender`: `String` (Required, enum: `['user', 'assistant', 'system']`)
  - `content`: `String` (Required)
  - `keyPoints`: `[String]` (Optional)
  - `relevantSections`: `[{ act: String, section: String, description: String }]` (Optional)
  - `citations`: `[{ title: String, court: String, citation: String, summary: String }]` (Optional)
  - `disclaimer`: `String` (Optional)
  - `feedback`: `String` (Optional, enum: `['like', 'dislike', 'none']`, default: `'none'`)
  - `tokenUsage`: `Number` (Optional)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ conversationId: 1, createdAt: 1 }`
- **Access Control**: Inherits parent conversation permissions.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f711",
  "conversationId": "6735a123f1a2b3c4d5e6f710",
  "sender": "assistant",
  "content": "Section 103 of Bharatiya Nyaya Sanhita, 2023 replaces Section 302 of the IPC...",
  "keyPoints": [
    "Section 103(1) covers individual murder penalty.",
    "Section 103(2) introduces codified mob lynching penalties."
  ],
  "relevantSections": [
    { "act": "BNS 2023", "section": "Section 103(1)", "description": "Punishment for murder" },
    { "act": "IPC 1860", "section": "Section 302", "description": "Former provision" }
  ],
  "citations": [
    { "title": "Tehseen S. Poonawalla v. UOI", "court": "Supreme Court", "citation": "(2018) 9 SCC 501", "summary": "Guidelines on mob lynching" }
  ],
  "disclaimer": "This intelligence analysis is provided for legal research and educational reference.",
  "createdAt": "2024-11-14T02:30:05.000Z"
}
```

---

#### 12. `analysis_runs`
- **Purpose**: Captures structured intelligence outputs produced by the Python AI service for documents.
- **Fields**:
  - `_id`: `ObjectId`
  - `documentId`: `ObjectId` (Required, ref: `'documents'`)
  - `caseId`: `ObjectId` (Required, ref: `'cases'`)
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `summary`: `String` (Required)
  - `parties`: `[{ role: String, entityName: String, representative: String }]` (Required)
  - `keyDates`: `[{ event: String, date: String, isLimitationDate: Boolean }]` (Required)
  - `statutoryProvisions`: `[String]` (Required)
  - `riskObservations`: `[{ severity: String, title: String, description: String, clauseReference: String }]` (Required)
  - `rawModelResponse`: `Object` (Optional; debug diagnostics)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ documentId: 1 }`
  - `{ caseId: 1, createdAt: -1 }`
- **Access Control**: Authorized case collaborators.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f712",
  "documentId": "6735a123f1a2b3c4d5e6f707",
  "caseId": "6735a123f1a2b3c4d5e6f705",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "summary": "Commercial lease for 14,500 sq.ft office space in Sector 62, Noida...",
  "parties": [
    { "role": "Lessor", "entityName": "CyberEdge Real Estate LLP", "representative": "Anil Singhania" }
  ],
  "keyDates": [
    { "event": "Lock-in Expiry", "date": "2027-10-31", "isLimitationDate": true }
  ],
  "statutoryProvisions": ["Transfer of Property Act 1882: Section 105", "Registration Act 1908: Sec 17"],
  "riskObservations": [
    { "severity": "High", "title": "Asymmetrical Indemnity", "description": "Lessee indemnifies Lessor unilaterally.", "clauseReference": "Clause 14.2" }
  ],
  "createdAt": "2024-11-12T14:42:00.000Z"
}
```

---

#### 13. `research_queries`
- **Purpose**: Records user precedent search patterns, hit rates, and query latency for optimization.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `queryText`: `String` (Required, max 500 chars)
  - `courtFilter`: `String` (Optional)
  - `provisionFilter`: `String` (Optional)
  - `resultCount`: `Number` (Required, default: 0)
  - `latencyMs`: `Number` (Required)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, createdAt: -1 }`
  - `{ queryText: 'text' }`
- **Access Control**: Creating user and system telemetry administrators.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f713",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "queryText": "Arnesh Kumar notice Section 41A CrPC guidelines",
  "courtFilter": "Supreme Court of India",
  "provisionFilter": "CrPC 41A / BNSS 35",
  "resultCount": 14,
  "latencyMs": 420,
  "createdAt": "2024-11-14T03:10:00.000Z"
}
```

---

#### 14. `saved_references`
- **Purpose**: User-saved bookmarks of statutory sections and judgment citations.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `referenceType`: `String` (Required, enum: `['judgment', 'statute_section', 'draft_clause']`)
  - `referenceId`: `ObjectId` (Optional; ref to `judgments` or `legal_provisions`)
  - `title`: `String` (Required, max 200 chars)
  - `citation`: `String` (Optional; e.g. `'(2017) 10 SCC 1'`)
  - `notes`: `String` (Optional, max 1000 chars)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, referenceType: 1 }`
  - `{ userId: 1, referenceId: 1 }` (Unique compound sparse)
- **Access Control**: Private to the bookmarking user.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f714",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "referenceType": "judgment",
  "referenceId": "6735a123f1a2b3c4d5e6f717",
  "title": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
  "citation": "(2017) 10 SCC 1",
  "notes": "Fundamental right to privacy under Article 21; cite in upcoming surveillance writ.",
  "createdAt": "2024-11-13T18:00:00.000Z"
}
```

---

### Category D: Legal Knowledge Metadata

#### 15. `legal_sources`
- **Purpose**: Canonical provenance record for all Acts, gazettes, rules, and court judgment registries ingested into NyayaAI.
- **Fields**:
  - `_id`: `ObjectId`
  - `sourceTitle`: `String` (Required, max 255 chars; e.g. `'Bharatiya Nyaya Sanhita, 2023'`)
  - `sourceType`: `String` (Required, enum: `['Central Act', 'State Act', 'Supreme Court Judgment', 'High Court Judgment', 'Law Commission Report', 'Gazette Notification']`)
  - `sourceUrl`: `String` (Optional; official gazette / supreme court URL)
  - `issuingAuthority`: `String` (Required; e.g. `'Parliament of India'`, `'Supreme Court of India'`)
  - `publicationDate`: `Date` (Required)
  - `documentVersion`: `String` (Required, default: `'1.0'`)
  - `storageKey`: `String` (Required; object storage path in `legal-corpus/`)
  - `ingestionStatus`: `String` (Required, enum: `['pending', 'chunked', 'indexed', 'failed']`, default: `'pending'`)
  - `totalChunks`: `Number` (Optional, default: 0)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ sourceTitle: 1 }`
  - `{ sourceType: 1 }`
  - `{ ingestionStatus: 1 }`
- **Access Control**: Read access to all authenticated users; Write access to Admin/System ingestion tasks.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f715",
  "sourceTitle": "The Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)",
  "sourceType": "Central Act",
  "sourceUrl": "https://www.mha.gov.in/sites/default/files/250883_english_01042024.pdf",
  "issuingAuthority": "Ministry of Home Affairs / Parliament of India",
  "publicationDate": "2023-12-25T00:00:00.000Z",
  "documentVersion": "1.0",
  "storageKey": "legal-corpus/statutes/BNS_2023_Act_45.pdf",
  "ingestionStatus": "indexed",
  "totalChunks": 842,
  "createdAt": "2024-07-01T00:00:00.000Z",
  "updatedAt": "2024-07-01T04:00:00.000Z"
}
```

---

#### 16. `legal_provisions`
- **Purpose**: Granular section-level statutory database supporting temporal validity, amendments, and cross-statute mappings.
- **Fields**:
  - `_id`: `ObjectId`
  - `sourceId`: `ObjectId` (Required, ref: `'legal_sources'`)
  - `actName`: `String` (Required; e.g. `'Bharatiya Nyaya Sanhita, 2023'`)
  - `actShortCode`: `String` (Required; e.g. `'BNS'`)
  - `sectionNumber`: `String` (Required; e.g. `'103'`, `'103(2)'`)
  - `provisionTitle`: `String` (Required; e.g. `'Punishment for murder'`)
  - `provisionText`: `String` (Required; full statutory body text)
  - `punishmentDetails`: `String` (Optional; e.g. `'Death or imprisonment for life, and shall also be liable to fine'`)
  - `effectiveFrom`: `Date` (Required; e.g. `2024-07-01` for BNS)
  - `effectiveTo`: `Date` (Optional; null for current active laws)
  - `isCurrent`: `Boolean` (Required, default: `true`)
  - `amendmentHistory`: `[{ amendmentAct: String, year: Number, description: String }]` (Optional)
  - `crossMappedProvision`: `{ actName: String, sectionNumber: String }` (Optional; e.g. maps BNS 103 to IPC 302)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ actShortCode: 1, sectionNumber: 1 }` (Unique compound index)
  - `{ isCurrent: 1 }`
  - `{ effectiveFrom: 1, effectiveTo: 1 }`
- **Access Control**: Read access to all authenticated users.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f716",
  "sourceId": "6735a123f1a2b3c4d5e6f715",
  "actName": "Bharatiya Nyaya Sanhita, 2023",
  "actShortCode": "BNS",
  "sectionNumber": "103",
  "provisionTitle": "Punishment for murder",
  "provisionText": "(1) Whoever commits murder shall be punished with death or imprisonment for life, and shall also be liable to fine.\n(2) When a group of five or more persons acting in concert commits murder on the ground of race, caste or community, sex, place of birth, language, personal belief or any other ground, each member of such group shall be punished with death or with imprisonment for life, and shall also be liable to fine.",
  "punishmentDetails": "Death or imprisonment for life, plus fine.",
  "effectiveFrom": "2024-07-01T00:00:00.000Z",
  "effectiveTo": null,
  "isCurrent": true,
  "amendmentHistory": [],
  "crossMappedProvision": {
    "actName": "Indian Penal Code, 1860",
    "sectionNumber": "302"
  },
  "createdAt": "2024-07-01T00:00:00.000Z",
  "updatedAt": "2024-07-01T00:00:00.000Z"
}
```

---

#### 17. `judgments`
- **Purpose**: Canonical repository of reported judgments, judicial benches, citations, and ratio decidendi.
- **Fields**:
  - `_id`: `ObjectId`
  - `sourceId`: `ObjectId` (Required, ref: `'legal_sources'`)
  - `caseName`: `String` (Required, max 255 chars)
  - `court`: `String` (Required; e.g. `'Supreme Court of India'`)
  - `neutralCitation`: `String` (Optional, unique, uppercase; e.g. `'2017 INSC 644'`)
  - `officialCitation`: `String` (Required; e.g. `'(2017) 10 SCC 1'`)
  - `judgmentDate`: `Date` (Required)
  - `benchMembers`: `[String]` (Required)
  - `decisionOutcome`: `String` (Required)
  - `ratioDecidendi`: `String` (Required)
  - `statutoryProvisionsCited`: `[String]` (Required)
  - `facts`: `String` (Required)
  - `issues`: `[String]` (Required)
  - `courtReasoning`: `String` (Required)
  - `authoritativeParagraphs`: `[{ paraNumber: Number, text: String }]` (Optional)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ neutralCitation: 1 }` (Unique sparse)
  - `{ officialCitation: 1 }`
  - `{ court: 1, judgmentDate: -1 }`
  - `{ caseName: 'text', ratioDecidendi: 'text' }`
- **Access Control**: Publicly searchable across all authenticated tiers.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f717",
  "sourceId": "6735a123f1a2b3c4d5e6f715",
  "caseName": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
  "court": "Supreme Court of India",
  "neutralCitation": "2017 INSC 644",
  "officialCitation": "(2017) 10 SCC 1",
  "judgmentDate": "2017-08-24T00:00:00.000Z",
  "benchMembers": ["J.S. Khehar, CJI", "J. Chelameswar", "D.Y. Chandrachud, J."],
  "decisionOutcome": "Unanimous (9:0) - Right to Privacy declared a Fundamental Right under Article 21",
  "ratioDecidendi": "Privacy is an intrinsic part of the right to life and personal liberty under Article 21.",
  "statutoryProvisionsCited": ["Constitution of India: Article 21", "Article 14", "Article 19"],
  "facts": "Validity of Aadhaar was challenged concerning fundamental privacy guarantees.",
  "issues": ["Whether Right to Privacy is a protected fundamental right under Part III?"],
  "courtReasoning": "Privacy postulates preservation of personal intimacies and dignity.",
  "createdAt": "2024-07-01T00:00:00.000Z",
  "updatedAt": "2024-07-01T00:00:00.000Z"
}
```

---

### Category E: Advanced Features

#### 18. `drafts`
- **Purpose**: Persists drafts generated by the legal drafting studio (notices, complaints, affidavits, bail petitions).
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `caseId`: `ObjectId` (Optional, ref: `'cases'`)
  - `templateType`: `String` (Required, enum: `['notice_recovery', 'consumer_complaint', 'bail_application', 'general_affidavit', 'police_complaint', 'reply_notice']`)
  - `title`: `String` (Required, max 200 chars)
  - `formData`: `Object` (Required; key-value pairs matching template inputs)
  - `generatedDraftText`: `String` (Required; full legal text)
  - `pdfStorageKey`: `String` (Optional; path in `generated-files/`)
  - `isVettedByAdvocate`: `Boolean` (Required, default: `false`)
  - `vettedBy`: `ObjectId` (Optional, ref: `'users'`)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, templateType: 1 }`
  - `{ caseId: 1 }` (Sparse)
- **Access Control**: Owner and authorized case members.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f718",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "caseId": null,
  "templateType": "notice_recovery",
  "title": "Legal Notice for Money Recovery - Sunrise Retail",
  "formData": {
    "senderName": "Arvind Kashyap",
    "recipientName": "M/s Sunrise Retail Pvt Ltd",
    "amountDue": "4,50,000",
    "interestRate": "18%",
    "noticePeriodDays": "15"
  },
  "generatedDraftText": "SPEED POST WITH ACKNOWLEDGEMENT DUE...\nLEGAL NOTICE FOR DEMAND...",
  "pdfStorageKey": "generated-files/usr_001/draft_001/Legal_Notice_Recovery.pdf",
  "isVettedByAdvocate": true,
  "vettedBy": "6735a123f1a2b3c4d5e6f701",
  "createdAt": "2024-11-14T02:00:00.000Z",
  "updatedAt": "2024-11-14T02:15:00.000Z"
}
```

---

#### 19. `courtroom_sessions`
- **Purpose**: Manages state and settings for educational virtual courtroom simulations.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `scenarioTitle`: `String` (Required, max 150 chars; e.g. `'Bail Hearing in Investment Fraud'`)
  - `userRole`: `String` (Required, enum: `['defence', 'prosecution']`)
  - `status`: `String` (Required, enum: `['In_Session', 'Adjourned', 'Concluded']`, default: `'In_Session'`)
  - `durationSeconds`: `Number` (Required, default: 0)
  - `finalGrade`: `String` (Optional; e.g. `'84/100 (Grade A)'`)
  - `advocacyAssessment`: `{ score: Number, strengths: [String], improvements: [String] }` (Optional)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, createdAt: -1 }`
- **Access Control**: Private to participating user.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f719",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "scenarioTitle": "Bail Hearing under Section 480 BNSS 2023",
  "userRole": "defence",
  "status": "Concluded",
  "durationSeconds": 522,
  "finalGrade": "84/100 (Grade A)",
  "advocacyAssessment": {
    "score": 84,
    "strengths": ["Accurate reference to Sec 35(3) BNSS", "Cited Satender Antil correctly"],
    "improvements": ["Propose concrete witness protection conditions"]
  },
  "createdAt": "2024-11-14T01:30:00.000Z",
  "updatedAt": "2024-11-14T01:40:00.000Z"
}
```

---

#### 20. `courtroom_messages`
- **Purpose**: Verbatim courtroom proceeding transcript (bench rulings, prosecution objections, defence arguments).
- **Fields**:
  - `_id`: `ObjectId`
  - `sessionId`: `ObjectId` (Required, ref: `'courtroom_sessions'`)
  - `speaker`: `String` (Required; e.g. `'Presiding Judge'`, `'Defence Counsel (You)'`)
  - `role`: `String` (Required, enum: `['bench', 'prosecution', 'defence']`)
  - `messageText`: `String` (Required)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ sessionId: 1, createdAt: 1 }`
- **Access Control**: Inherits parent courtroom session permissions.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f720",
  "sessionId": "6735a123f1a2b3c4d5e6f719",
  "speaker": "Presiding Judge",
  "role": "bench",
  "messageText": "Court is now in session. Counsel, please address the court on the nature of the recovery.",
  "createdAt": "2024-11-14T01:30:15.000Z"
}
```

---

### Category F: Academy & Education

#### 21. `academy_subjects`
- **Purpose**: Master curriculum definition for legal subjects (Constitutional Law, BNS, BNSS, CPC, Torts).
- **Fields**:
  - `_id`: `ObjectId`
  - `subjectCode`: `String` (Required, unique, uppercase; e.g. `'LAW-101'`)
  - `title`: `String` (Required, max 100 chars)
  - `description`: `String` (Required)
  - `icon`: `String` (Required, default: `'BookOpen'`)
  - `orderIndex`: `Number` (Required, default: 0)
  - `isActive`: `Boolean` (Required, default: `true`)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ subjectCode: 1 }` (Unique)
  - `{ orderIndex: 1 }`
- **Access Control**: Read access for all; Write access for Admin.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f721",
  "subjectCode": "LAW-101",
  "title": "Constitutional Law of India",
  "description": "Fundamental Rights, Directive Principles, and Writ Jurisdictions under Articles 32 & 226.",
  "icon": "Landmark",
  "orderIndex": 1,
  "isActive": true,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

---

#### 22. `lessons`
- **Purpose**: Modular units within an academy subject with instructional content and landmark judgments.
- **Fields**:
  - `_id`: `ObjectId`
  - `subjectId`: `ObjectId` (Required, ref: `'academy_subjects'`)
  - `title`: `String` (Required, max 150 chars)
  - `moduleIndex`: `Number` (Required, default: 1)
  - `contentMarkdown`: `String` (Required)
  - `keyPrecedents`: `[String]` (Optional)
  - `statutorySections`: `[String]` (Optional)
  - `estimatedMinutes`: `Number` (Required, default: 20)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ subjectId: 1, moduleIndex: 1 }`
- **Access Control**: Read access for all; Write access for Admin.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f722",
  "subjectId": "6735a123f1a2b3c4d5e6f721",
  "title": "Right to Privacy & the Three-Fold Test",
  "moduleIndex": 3,
  "contentMarkdown": "In K.S. Puttaswamy (2017), the Supreme Court articulated the three-fold test...",
  "keyPrecedents": ["(2017) 10 SCC 1", "(1978) 1 SCC 248"],
  "statutorySections": ["Constitution of India: Article 21"],
  "estimatedMinutes": 25,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

---

#### 23. `quizzes`
- **Purpose**: Question bank items for judicial exams, preliminary tests, and practice drills.
- **Fields**:
  - `_id`: `ObjectId`
  - `subjectId`: `ObjectId` (Required, ref: `'academy_subjects'`)
  - `lessonId`: `ObjectId` (Optional, ref: `'lessons'`)
  - `questionText`: `String` (Required)
  - `options`: `[String]` (Required, min 4 items)
  - `correctOptionIndex`: `Number` (Required, 0-indexed)
  - `statutoryExplanation`: `String` (Required)
  - `difficulty`: `String` (Required, enum: `['Easy', 'Intermediate', 'Advanced']`, default: `'Intermediate'`)
  - `targetExam`: `String` (Optional; e.g. `'Judicial Services Preliminary'`)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ subjectId: 1, difficulty: 1 }`
- **Access Control**: Read access for all; Write access for Admin.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f723",
  "subjectId": "6735a123f1a2b3c4d5e6f721",
  "questionText": "Which provision of Bharatiya Nyaya Sanhita defines punishment for murder?",
  "options": ["Section 99", "Section 103", "Section 115", "Section 124"],
  "correctOptionIndex": 1,
  "statutoryExplanation": "Section 103 of BNS defines punishment for murder, with sub-section (2) penalizing mob lynching.",
  "difficulty": "Intermediate",
  "targetExam": "Judicial Services Preliminary",
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

---

#### 24. `quiz_attempts`
- **Purpose**: Student test submissions, recording answers, accuracy, and review history.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, ref: `'users'`)
  - `subjectId`: `ObjectId` (Required, ref: `'academy_subjects'`)
  - `totalQuestions`: `Number` (Required)
  - `correctCount`: `Number` (Required)
  - `scorePercentage`: `Number` (Required)
  - `answers`: `[{ quizId: ObjectId, selectedOptionIndex: Number, isCorrect: Boolean }]` (Required)
  - `timeTakenSeconds`: `Number` (Required)
  - `createdAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1, subjectId: 1, createdAt: -1 }`
- **Access Control**: Private to attempting student.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f724",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "subjectId": "6735a123f1a2b3c4d5e6f721",
  "totalQuestions": 10,
  "correctCount": 9,
  "scorePercentage": 90,
  "answers": [
    { "quizId": "6735a123f1a2b3c4d5e6f723", "selectedOptionIndex": 1, "isCorrect": true }
  ],
  "timeTakenSeconds": 340,
  "createdAt": "2024-11-14T03:00:00.000Z"
}
```

---

#### 25. `student_progress`
- **Purpose**: Aggregates syllabus progress, study streak days, and mock percentiles.
- **Fields**:
  - `_id`: `ObjectId`
  - `userId`: `ObjectId` (Required, unique, ref: `'users'`)
  - `overallCompletionPercentage`: `Number` (Required, default: 0)
  - `activeStudyStreakDays`: `Number` (Required, default: 0)
  - `lastActiveDate`: `Date` (Required, default: Date.now)
  - `mockTestPercentile`: `Number` (Optional, default: 0)
  - `completedLessonIds`: `[ObjectId]` (Optional, ref: `'lessons'`)
  - `subjectProgress`: `[{ subjectId: ObjectId, completionPercentage: Number }]` (Optional)
  - `createdAt`: `Date` (Auto-timestamp)
  - `updatedAt`: `Date` (Auto-timestamp)
- **Indexes**:
  - `{ userId: 1 }` (Unique)
  - `{ mockTestPercentile: -1 }`
- **Access Control**: Private to student.
- **Example Document**:
```json
{
  "_id": "6735a123f1a2b3c4d5e6f725",
  "userId": "6735a123f1a2b3c4d5e6f701",
  "overallCompletionPercentage": 61,
  "activeStudyStreakDays": 12,
  "lastActiveDate": "2024-11-14T03:00:00.000Z",
  "mockTestPercentile": 94.2,
  "completedLessonIds": ["6735a123f1a2b3c4d5e6f722"],
  "subjectProgress": [
    { "subjectId": "6735a123f1a2b3c4d5e6f721", "completionPercentage": 75 }
  ],
  "createdAt": "2024-01-15T10:00:00.000Z",
  "updatedAt": "2024-11-14T03:00:00.000Z"
}
```

---

## 4. Qdrant Vector Database Architecture

Qdrant acts as the **dedicated vector engine** for semantic search and hybrid retrieval.

### 4.1 Collection Inventory

| Qdrant Collection | Data Domain | Sensitivity | Hybrid Retrieval Support |
|---|---|---|---|
| `legal_statute_chunks` | Central & State Acts, BNS, BNSS, BSA, IPC | Public Legal Corpus | Dense (Gemini) + Sparse (BM25) |
| `legal_judgment_chunks` | Supreme Court & High Court judgments | Public Legal Corpus | Dense (Gemini) + Sparse (BM25) |
| `case_document_chunks` | Private case filings, contracts, petitions | Confidential Tenant Data | Dense (Gemini) + Server-Masked Payload Filter |

### 4.2 Vector Configuration Specifications
- **Embedding Model**: Google Gemini Embedding (`gemini-embedding-2`, 768d MRL, replacing retired `text-embedding-004`)
- **Dense Vector Dimensions**: `768` floats
- **Distance Metric**: `Cosine`
- **Sparse Vector**: BM25 / SPLADE for exact statutory section numbers (e.g. `'103(2)'`, `'41A'`)
- **HNSW Parameters**:
  - `m: 16`
  - `ef_construct: 100`
  - `on_disk: true` (for scalable SSD persistence)

### 4.3 Payload Schemas

#### Collection 1: `legal_statute_chunks`
```json
{
  "source_id": "6735a123f1a2b3c4d5e6f715",
  "act_name": "Bharatiya Nyaya Sanhita, 2023",
  "section_number": "103(2)",
  "chunk_text": "When a group of five or more persons acting in concert commits murder on the ground of race, caste or community...",
  "effective_from": "2024-07-01",
  "effective_to": null,
  "source_url": "https://www.mha.gov.in/..."
}
```

#### Collection 2: `legal_judgment_chunks`
```json
{
  "source_id": "6735a123f1a2b3c4d5e6f717",
  "case_name": "Justice K.S. Puttaswamy v. Union of India",
  "court": "Supreme Court of India",
  "citation": "(2017) 10 SCC 1",
  "judgment_date": "2017-08-24",
  "paragraph_number": 298,
  "chunk_text": "The right of privacy is a fundamental right. It is a right which protects the inner sphere of the individual...",
  "source_url": "https://main.sci.gov.in/..."
}
```

#### Collection 3: `case_document_chunks` (Confidential Tenant Data)
```json
{
  "document_id": "6735a123f1a2b3c4d5e6f707",
  "owner_user_id": "6735a123f1a2b3c4d5e6f701",
  "case_id": "6735a123f1a2b3c4d5e6f705",
  "page_number": 14,
  "chunk_number": 3,
  "chunk_text": "Clause 14.2: The Lessee covenants to indemnify and hold harmless the Lessor against all losses, damages..."
}
```

> **MANDATORY SECURITY FILTER RULE**:  
> Every query to `case_document_chunks` MUST be wrapped by Node.js with:
> `must: [{ key: "case_id", match: { value: <verified_case_id> } }, { key: "owner_user_id", match: { value: <verified_user_id> } }]`.  
> The client browser is never trusted to supply filter arguments.

---

## 5. Private Object Storage Architecture

Unstructured PDF and DOCX binaries reside exclusively in private object storage.

### 5.1 Storage Directory Structure
```
s3://nyaya-ai-storage/
│
├── legal-corpus/                      # Public Legal Knowledge Base (Read-only for users)
│   ├── statutes/                      # Official Gazette Acts & Codes
│   │   └── {act-id}.pdf
│   └── judgments/                     # High Court & Supreme Court Reported Judgments
│       └── {citation-id}.pdf
│
├── user-documents/                    # Confidential Client Files (Strict Tenant Isolation)
│   └── {user-id}/
│       └── {case-id}/
│           └── {document-id}/
│               └── original_{filename}.pdf
│
└── generated-files/                   # Output Drafts & Exported PDF Dossiers
    └── {user-id}/
        └── {draft-id}/
            └── draft_{timestamp}.pdf
```

### 5.2 Storage Access Policies
1. **No Public Bucket Access**: All buckets have public access blocked (`ACL: private`).
2. **Short-Lived Signed URLs**: Uploads and downloads use pre-signed URLs with a maximum TTL of **15 minutes** (900 seconds).
3. **MIME & Antivirus Validation**: Files uploaded through pre-signed URLs undergo post-upload validation against expected byte counts and SHA-256 signatures before being queued for OCR parsing.
