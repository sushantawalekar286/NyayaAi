# Nyaya AI — Academic Project Report

> **Project Title:** Nyaya AI — An AI-Powered Indian Legal Intelligence, Document Forensics & Voice Assistance Platform  
> **Institution:** `[Placeholder: Department of Computer Science / Software Engineering, University / Institute Name]`  
> **Student / Author(s):** `[Placeholder: Student Name(s) & Roll Number(s)]`  
> **Academic Supervisor / Guide:** `[Placeholder: Faculty Guide Name & Designation]`  
> **Academic Term:** `[Placeholder: Semester / Academic Year]`  
> **Current Deployment Governance Mode:** `ACADEMIC_NON_COMMERCIAL` (`COMMERCIAL_ELIGIBLE` holds `0` vectors / `NOT_APPROVED`)

---

## Executive Overview

This Academic Project Report documents the engineering analysis, locked multi-tier system architecture, database & vector storage design, security engineering, Retrieval-Augmented Generation (RAG) workflows, real-time duplex PCM voice subsystem, dual-corpus dataset licence compliance, testing evidence, and current operational status of **Nyaya AI**.

Every architectural fact, API endpoint, database collection, model identifier, test suite count, and vector index metric reported in this repository corresponds directly to audited source code and live system state. Where modules represent UI previews (`PREVIEW_FEATURES`) or incomplete archival batch ingestion (`archive.zip` Supreme Court PDFs), their exact maturity state is stated candidly without overstatement.

---

## Chapters

| # | Chapter | Focus |
|---|---|---|
| 01 | [01_Abstract.md](01_Abstract.md) | Executive abstract, technical novelty, dual-corpus governance & verification scope |
| 02 | [02_Introduction.md](02_Introduction.md) | Indian legal ecosystem context, 2024 criminal code reform (BNS/BNSS/BSA) & role beneficiaries |
| 03 | [03_Problem_Statement_and_Objectives.md](03_Problem_Statement_and_Objectives.md) | Hallucination, temporal mixing, PDF scanning & IP compliance problems and project goals |
| 04 | [04_Existing_and_Proposed_System.md](04_Existing_and_Proposed_System.md) | Comparative study against traditional legal portals and generic chatbots vs. Nyaya AI |
| 05 | [05_Feasibility_Study.md](05_Feasibility_Study.md) | Technical, operational, economic, and legal/licensing feasibility analysis |
| 06 | [06_Software_Requirements_Specification.md](06_Software_Requirements_Specification.md) | Functional & non-functional SRS, RBAC constraints & external hardware/software needs |
| 07 | [07_System_Architecture.md](07_System_Architecture.md) | 4-tier architecture, gateway isolation, internal microservice boundaries & ADRs |
| 08 | [08_Technology_Stack.md](08_Technology_Stack.md) | Locked frontend, Node.js, Python FastAPI, MongoDB, Qdrant, NVIDIA NIM & Gemini stack |
| 09 | [09_Module_Design.md](09_Module_Design.md) | Detailed breakdown of implemented core modules vs. preview/prototype modules |
| 10 | [10_Database_and_Vector_Storage_Design.md](10_Database_and_Vector_Storage_Design.md) | Normalized 25-collection MongoDB schema & Qdrant dual-corpus 2048d vector collections |
| 11 | [11_AI_RAG_and_Voice_Architecture.md](11_AI_RAG_and_Voice_Architecture.md) | RAG orchestration, `CitationVerifier`, Situation Research schemas & PCM WebSocket voice |
| 12 | [12_API_and_Integration_Design.md](12_API_and_Integration_Design.md) | Public `/api/v1/*` REST gateway, WebSocket proxy & internal FastAPI service contracts |
| 13 | [13_Security_RBAC_and_Data_Governance.md](13_Security_RBAC_and_Data_Governance.md) | 6-layer Defense-in-Depth, JWT/SHA-256 sessions, RBAC, tenancy & `LicenseSafeguardError` |
| 14 | [14_Implementation_Details.md](14_Implementation_Details.md) | Key source structure, OCR fallback, PDF chunking, schema repair & local PCM TTS worker |
| 15 | [15_User_Interface_and_Screenshots.md](15_User_Interface_and_Screenshots.md) | Verified UI workflows & embedded screenshots from `assets/` |
| 16 | [16_Testing_and_Verification.md](16_Testing_and_Verification.md) | Automated backend/AI test suites (`25` + `32` files), RBAC boundary & browser E2E audits |
| 17 | [17_Results_and_Current_Status.md](17_Results_and_Current_Status.md) | Observed live MongoDB, Qdrant, `IndicLegalQA`, and Supreme Court PDF ingestion metrics |
| 18 | [18_Limitations_and_Legal_Disclaimer.md](18_Limitations_and_Legal_Disclaimer.md) | Current ingestion completeness, preview modules, commercial restrictions & statutory disclaimer |
| 19 | [19_Conclusion_and_Future_Scope.md](19_Conclusion_and_Future_Scope.md) | Project synthesis & technical/regulatory roadmap toward future commercial readiness |
| 20 | [20_References.md](20_References.md) | Statutory acts, academic datasets, frameworks, AI model cards & internal project specs |

---

## Editable Architecture Diagrams (`diagrams/`)

- [use_case_diagram.md](diagrams/use_case_diagram.md) — Actor-to-feature UML use case model across 4 RBAC roles
- [context_diagram_level_0.md](diagrams/context_diagram_level_0.md) — DFD Level 0 system context boundary
- [dfd_level_1.md](diagrams/dfd_level_1.md) — DFD Level 1 logical subsystems and data stores
- [dfd_level_2.md](diagrams/dfd_level_2.md) — DFD Level 2 RAG, schema repair, and `CitationVerifier` pipeline
- [system_architecture_diagram.md](diagrams/system_architecture_diagram.md) — Complete four-tier runtime architecture
- [component_diagram.md](diagrams/component_diagram.md) — Monorepo source module dependencies
- [deployment_diagram.md](diagrams/deployment_diagram.md) — Local Windows/Linux runtime vs. production S3 target
- [database_er_diagram.md](diagrams/database_er_diagram.md) — Normalized MongoDB entity relationships
- [ai_rag_flow_diagram.md](diagrams/ai_rag_flow_diagram.md) — End-to-end RAG and Situation Research pipeline
- [voice_ai_sequence_diagram.md](diagrams/voice_ai_sequence_diagram.md) — Full-duplex WebSocket PCM sequence diagram
- [authentication_sequence_diagram.md](diagrams/authentication_sequence_diagram.md) — JWT login, refresh rotation & logout sequence
- [api_request_flow_diagram.md](diagrams/api_request_flow_diagram.md) — Express gateway to FastAPI request lifecycle

---

## Technical Documentation & Screenshots

- Root Overview: [../../README.md](../../README.md)
- Technical Guides (`docs/technical/`): [ARCHITECTURE.md](../technical/ARCHITECTURE.md) • [API_REFERENCE.md](../technical/API_REFERENCE.md) • [DATABASE_DESIGN.md](../technical/DATABASE_DESIGN.md) • [SECURITY.md](../technical/SECURITY.md) • [SETUP_AND_INSTALLATION.md](../technical/SETUP_AND_INSTALLATION.md) • [PROJECT_STATUS_AND_ROADMAP.md](../technical/PROJECT_STATUS_AND_ROADMAP.md)
- Captured System Screenshots (`assets/`): `NYAYAI_P0_11_BROWSER_E2E_sources.png`, `NYAYAI_P0_11_BROWSER_E2E_mobile.png`, `NYAYAI_P0_12_VOICE_DESKTOP.png`, `NYAYAI_P0_12_VOICE_MOBILE.png`
