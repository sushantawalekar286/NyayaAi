# NyayaAI Database Schema

MongoDB database is configured as `nyaya_ai`. The following list is derived from existing Mongoose models and should be cross-checked when changing schemas.

| Model | Collection | Key fields/ownership | Relationships/indexes |
|---|---|---|---|
| User | `users` | fullName, normalized email, passwordHash, role, profile fields, verification/status, reset-token hash | unique email; role index |
| Session | default Mongoose collection | refresh-session/token metadata | belongs to User |
| Case | `cases` | ownerId, caseRefNumber, title, court, caseType, status, client/opposing party, hearing, intelligence status | owner/archived, status, hearing indexes |
| CaseMember | default | caseId, userId, role/status and permissions | case/user membership |
| CaseParty | default | caseId, party identity/type, claims, provenance | references case, documents and evidence |
| CaseIssue | default | caseId, description, statutory provisions, facts, sources, verification | references parties/evidence/documents |
| TimelineEvent | default | caseId, event details/date/type and verification | references case/documents |
| EvidenceItem | default | caseId, exhibit metadata, custody/collection, storage/provenance | references case/document/user |
| CaseIntelligenceReport | default | caseId, createdBy, version/status, party/issue/chronology/contradiction/statute/evidence summaries | references active report from Case |
| CasePrecedent | default | caseId and judgment/precedent metadata or citation and relevance | references case/judgment |
| Document | default | caseId, ownerId, file metadata, `storageKey`, SHA-256, processing/intelligence/summary/FIR/notice/contract state | owner/category/status indexes; no raw blob |
| DocumentChatSession | default | document or document set, owner, status | references User/Document |
| DocumentChatMessage | default | session/document, sender/content/citations/sources | normalized chat collection |
| DocumentComparison | default | owner, source documents, status/results | references documents |
| Conversation | `conversations` | userId, caseId, title, category, pinned/status, lastMessageAt | user/time and case indexes |
| Message | `messages` | conversationId, userId, sender, status, content, sections, citations, sources, feedback | conversation chronological index |
| VoiceSession | `voice_sessions` | sessionId, userId, caseId, language/status, turns, latency metrics | user/time and case indexes |
| Judgment | default | court, case name, citation, date, bench, summary, cited precedents, sources | judgment search metadata |
| LegalSource | default | source identity, jurisdiction/type/status and ingestion metadata | legal corpus catalog |
| LegalProvision | default | act/source, section/article, text/version/effective dates, amendments/cross-mappings | temporal/statutory metadata |
| AuditLog | default | actor/action/resource metadata | audit trail |
| Notification | default | recipient/type/read/status | user notification data |

## Ownership and isolation
- `User` is the root identity for user-owned cases, documents, conversations, voice sessions, and notifications.
- `Case.ownerId` plus accepted `CaseMember` records define collaboration access.
- Child case records reference `caseId`; they must not embed unbounded arrays.
- `Document.ownerId` and optional `caseId` define private document scope.
- Qdrant private points use `owner_user_id` and `case_id`, injected only after Node authorization.

## Field governance
- Timestamps are required on business entities.
- Emails are lowercased and trimmed with a unique index.
- Session refresh credentials must be hashed, never plaintext.
- Existing collection names and enum values are frozen. Schema changes require a written migration, compatibility plan, and rollback.
