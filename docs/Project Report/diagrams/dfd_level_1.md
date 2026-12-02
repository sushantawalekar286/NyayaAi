# Data Flow Diagram (DFD Level 1) — Nyaya AI Subsystems

This Level 1 DFD decomposes **Nyaya AI** into its primary logical processing subsystems (`1.0` through `6.0`) alongside the persistent data stores (`D1`–`D4`).

```mermaid
flowchart TD
    User["Authenticated End User / Admin"]

    P1(("1.0 Auth, RBAC & Session Management"))
    P2(("2.0 Legal Chat & Citation Grounding"))
    P3(("3.0 Situation & Precedent Research"))
    P4(("4.0 Document Forensics & Case Workspace"))
    P5(("5.0 Real-Time Duplex Voice Processing"))
    P6(("6.0 Dual-Corpus KB Ingestion & Governance"))

    D1[("D1 MongoDB - Users, Sessions, Audit Logs")]
    D2[("D2 MongoDB - Cases, Documents, Chats, Legal Metadata")]
    D3[("D3 Private Storage - Binary PDF/DOCX Files")]
    D4[("D4 Qdrant - Dual-Corpus & Private Case Vectors")]

    User -->|"Credentials, Profile Requests"| P1
    P1 <-->|"Verify Hash, Refresh Sessions, Write Audit"| D1
    P1 -->|"Verified JWT + User Context"| P2
    P1 -->|"Verified JWT + User Context"| P3
    P1 -->|"Verified JWT + Tenancy Context"| P4
    P1 -->|"JWT + Short-Lived WS Session Token"| P5

    User -->|"Legal Queries & Conversation Actions"| P2
    P2 <-->|"Academic Corpus Retrieval"| D4
    P2 <-->|"Save Conversations & Verified Citations"| D2
    P2 -->|"Grounded Legal Answer"| User

    User -->|"Factual Situation / Judgment Search"| P3
    P3 <-->|"Hybrid Judgment, QA & Statute Search"| D4
    P3 <-->|"Read Judgment Records"| D2
    P3 -->|"Structured Fact, Prosecution & Defence JSON"| User

    User -->|"Uploads, Analysis Triggers, Case Edits"| P4
    P4 <-->|"Write/Stream Binary Files via Storage Keys"| D3
    P4 <-->|"Index & Query Owner-Filtered Chunks"| D4
    P4 <-->|"Persist Case Briefs, Parties, Analysis Reports"| D2
    P4 -->|"Analysis Output & Executive Briefs"| User

    User <-->|"16 kHz Audio In / 24 kHz PCM Audio Out"| P5
    P5 <-->|"Grounded Legal Context"| D4
    P5 -->|"Persist Transcripts & Latency"| D2

    User -->|"Admin Batch Commands & Licence Policy"| P6
    P6 -->|"Upsert Tagged Academic Vectors"| D4
    P6 <-->|"Checkpoint State & SC Document Sync"| D2
```

## Process Decomposition Highlights
- Process **1.0** validates identity and attaches server-side tenancy (`userId`, `role`) plus `X-Legal-Corpus` before any downstream AI process executes.
- Stores **D2** and **D3** enforce ADR-003 separation: binary artifacts never enter MongoDB; only storage keys and SHA-256 checksums are saved.
- Store **D4** physically partitions `academic_legal_*` from empty fail-closed `commercial_legal_*` collections.
