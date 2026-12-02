# Chapter 04 — Existing and Proposed System

## 4.1 Analysis of Existing Systems

Existing legal assistance options available to Indian users typically fall into three categories, each carrying structural limitations:

1. **Legacy Commercial Legal Databases (e.g., Manupatra, SCC Online)**
   - **Strengths**: Extensive curated precedent archives and headnotes for professional advocates.
   - **Limitations**: High subscription cost inaccessible to ordinary citizens and students; boolean/keyword-centric search workflows; no automated FIR/contract extraction, structured prosecution/defence scenario decomposition, or interactive duplex voice interface.
2. **Public Judicial Portals (e.g., e-Courts, India Code, e-SCR)**
   - **Strengths**: Authoritative primary public records.
   - **Limitations**: Siloed between statutory PDF repositories and order lookups; manual effort required to cross-map IPC/CrPC/IEA provisions to BNS/BNSS/BSA or synthesize precedents against factual timelines.
3. **General-Purpose Consumer AI Chatbots**
   - **Strengths**: Natural-language explanations and rapid summarization.
   - **Limitations**: Lack persistent case workspaces, invent statutory section numbers or case citations without a `CitationVerifier`, confuse pre-2024 and post-2024 codes, provide no tenant-isolated private document storage, and lack dataset licence separation.

## 4.2 Comparative Matrix: Existing vs. Proposed Nyaya AI System

| Evaluation Dimension | Legacy Legal Databases | Generic AI Chatbots | Proposed Nyaya AI Platform |
|---|---|---|---|
| **Role-Based Workspaces** | Single subscription view | Flat chat history only | 4 canonical RBAC roles (`Citizen`, `Law Student`, `Lawyer`, `Admin`) |
| **Hallucination Control** | Manual user reading | None (unverified generation) | Grounded Qdrant RAG + `CitationVerifier` + `INSUFFICIENT_COMMERCIAL_EVIDENCE` guard |
| **IPC vs. BNS Regime Handling** | Separate manual search | Frequent silent mixing | Explicit regime separation + `STATUTORY_CHANGE_DATE` (`2024-07-01`) checks |
| **Case Situation Decomposition** | Not supported | Unstructured prose | Verified JSON stages: Facts (`F1, F2...`) -> Prosecution -> Defence |
| **Document Forensics & OCR** | External manual PDF tools | Ephemeral chat upload only | Persistent private storage + OCR fallback + FIR, Notice, Contract, Compare & Doc Chat |
| **Collaborative Case Docket** | Not available | Not available | Normalized MongoDB Cases, Parties, Issues, Evidence, Timelines & Executive Briefs |
| **Real-Time Voice Mode** | Not available | Cloud-locked voice | WebSocket PCM proxy (`local_pcm_rag` zero-cost fallback + optional Gemini Live) |
| **Dataset Licence Isolation** | Publisher proprietary | Opaque training mix | Physical Qdrant + MongoDB split (`ACADEMIC_NON_COMMERCIAL` vs empty `COMMERCIAL_ELIGIBLE`) |

## 4.3 Advantages of the Proposed Architecture

By combining deterministic REST/WebSocket security engineering in Node.js with specialized Python AI pipelines, Nyaya AI avoids single-monolith fragility. Even when optional cloud keys (such as `GEMINI_API_KEY`) are unconfigured, the local PCM voice mode (`local_pcm_rag`) sustains end-to-end voice interaction, while dual-corpus boundaries protect the project legally from accidental commercial misuse of `CC BY-NC-SA 4.0` datasets.
