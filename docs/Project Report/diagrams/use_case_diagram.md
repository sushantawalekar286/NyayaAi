# UML Use Case Diagram — Nyaya AI

This diagram models the interactions between Nyaya AI's four canonical RBAC roles (`Citizen`, `Law Student`, `Lawyer`, and `Admin`) and the implemented vs. preview platform capabilities enforced across React (`featureAccess.js`) and Express (`permission.config.js`).

```mermaid
flowchart LR
    subgraph Actors["Primary Actors"]
        Citizen["Citizen"]
        Student["Law Student"]
        Lawyer["Lawyer"]
        Admin["Platform Admin"]
    end

    subgraph CoreAI["Implemented Core Legal Intelligence"]
        UC1(["Register, Login & Manage Profile"])
        UC2(["Ask Legal AI - Grounded RAG Chat"])
        UC3(["Situation-Based Case Research"])
        UC4(["Judgment & Precedent Search"])
        UC5(["Real-Time Voice Assistant - WS Audio"])
    end

    subgraph Practice["Practice & Document Forensics"]
        UC6(["Upload & Extract Documents + OCR"])
        UC7(["FIR, Legal Notice, Contract & Summary Analysis"])
        UC8(["Multi-Document Comparison & Doc Chat"])
        UC9(["Case Workspace, Evidence, Timeline & Briefs"])
    end

    subgraph Preview["Preview / In-Development Modules"]
        UC10(["Citizen Help & Emergency Helplines UI"])
        UC11(["Virtual Courtroom Moot Simulation UI"])
        UC12(["Legal Drafting Template Studio UI"])
        UC13(["Law Academy & Judiciary MCQs UI"])
    end

    subgraph Governance["Admin Governance & Dual-Corpus KB"]
        UC14(["Manage Users, Roles & Audit Logs"])
        UC15(["Inspect Health, KB Stats & SC Batch Ingestion"])
        UC16(["Enforce Academic vs Commercial Licence Gates"])
    end

    Citizen --> UC1
    Citizen --> UC2
    Citizen --> UC3
    Citizen --> UC4
    Citizen --> UC5
    Citizen --> UC10

    Student --> UC1
    Student --> UC2
    Student --> UC3
    Student --> UC4
    Student --> UC5
    Student --> UC6
    Student --> UC7
    Student --> UC8
    Student --> UC9
    Student --> UC11
    Student --> UC12
    Student --> UC13

    Lawyer --> UC1
    Lawyer --> UC2
    Lawyer --> UC3
    Lawyer --> UC4
    Lawyer --> UC5
    Lawyer --> UC6
    Lawyer --> UC7
    Lawyer --> UC8
    Lawyer --> UC9
    Lawyer --> UC10
    Lawyer --> UC11
    Lawyer --> UC12

    Admin --> UC14
    Admin --> UC15
    Admin --> UC16
    Admin --> UC2
    Admin --> UC6
    Admin --> UC9
```

## Component Notes
- **Authentication (`UC1`) & Core AI (`UC2–UC5`)**: Shared across all four roles via `COMMON_PERMISSIONS`, `use_case_research`, and `voicePrivateResourceBoundary`.
- **Document & Case Modules (`UC6–UC9`)**: Denied to `Citizen`; enabled for `Law Student`, `Lawyer`, and `Admin` under `use_document_analysis` and `use_case_workspace`.
- **Preview Modules (`UC10–UC13`)**: Marked in `PREVIEW_FEATURES`; role-gated in the UI and planned for future backend AI wiring.
- **Administration (`UC14–UC16`)**: Strictly restricted to `Admin` via `roleMiddleware(['Admin'])` and granular feature permissions.
