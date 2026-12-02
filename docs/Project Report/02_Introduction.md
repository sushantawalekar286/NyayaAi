# Chapter 02 — Introduction

## 2.1 Background of Legal Technology in India

Access to timely, accurate legal information in India remains unevenly distributed between experienced practitioners and everyday litigants or law students. Legal reasoning in the Indian jurisdiction requires navigating layered statutes enacted by Parliament, procedural rules across district courts and High Courts, and decades of binding Supreme Court precedent. While digital court initiatives such as e-Courts and the Supreme Court Electronic Reports (e-SCR) have expanded raw access to judicial orders, parsing unstructured multi-page PDF judgments and mapping legal facts to relevant statutory sections still requires extensive manual effort.

Simultaneously, on **1 July 2024** (`STATUTORY_CHANGE_DATE` recorded in `situation_research_service.py`), India's three foundational criminal enactments transitioned from colonial statutes to newly codified legislation:
- **Indian Penal Code (IPC), 1860** -> **Bharatiya Nyaya Sanhita (BNS), 2023**
- **Code of Criminal Procedure (CrPC), 1973** -> **Bharatiya Nagarik Suraksha Sanhita (BNSS), 2023**
- **Indian Evidence Act (IEA), 1872** -> **Bharatiya Sakshya Adhiniyam (BSA), 2023**

Because pre-July 2024 incidents continue to be governed by IPC/CrPC/IEA under transitional saving clauses whereas post-July 2024 occurrences invoke BNS/BNSS/BSA, legal software must maintain explicit **temporal provenance** rather than treating legacy and modernized codes as interchangeable.

## 2.2 Overview of Nyaya AI

**Nyaya AI** is engineered to serve as an integrated, grounded legal research, document intelligence, case organization, and voice-interaction platform tailored specifically for Indian jurisprudence. Rather than acting as an unconstrained text generator, Nyaya AI combines:
- **Grounded Statutory & Judgment RAG**: Semantic vector retrieval over Qdrant paired with `CitationVerifier` to flag unsupported citations or unverified BSA-to-IEA mappings.
- **Structured Situation Research**: Independent multi-stage JSON reasoning pipelines distinguishing user-reported allegations from verified evidence, prosecution theories, and defence counter-arguments.
- **Forensic Legal Document Processing**: Automated extraction, OCR fallback for scanned filings, document classification, summarization, First Information Report (FIR) inspection, legal notice review, contract risk analysis, multi-document comparison, and per-document RAG chat.
- **Collaborative Case Workspaces**: Normalized tracking of case matters, team members, parties, legal issues, timelines, evidence exhibits, attached precedents, and versioned Executive Case Briefs.
- **Real-Time Voice Assistant**: Full-duplex PCM WebSocket communication across `English`, `Hindi`, `Marathi`, `Bengali`, `Tamil`, `Telugu`, and `Gujarati` (`VOICE_LANGUAGES`), operable both via cloud Gemini Live and locally via `faster-whisper` STT + Windows `System.Speech` `24 kHz` PCM synthesis.

## 2.3 Target User Archetypes

Nyaya AI enforces dedicated workflows and boundaries for four user roles configured in `permission.config.js` and `featureAccess.js`:
1. **Citizens**: Gain access to plain-language RAG Legal Chat, Situation-Based Case Research, Real-Time Voice Assistant, and Citizen Legal Rights preview guides, while remaining isolated from professional litigation workspace and administration routes.
2. **Law Students**: Access RAG Chat, Situation Research, Document Forensics, Case Workspace, Voice Assistant, and academic preview tools (Virtual Courtroom simulation UI, Legal Drafting studio UI, and Law Student Academy MCQs UI).
3. **Lawyers (Advocates)**: Operate full Case Workspaces with Evidence/Party/Issue/Timeline tracking, Case Intelligence Executive Briefs, Document Comparison, Specialized Analyzers, and Research tools.
4. **Administrators**: Manage platform users, role updates, account status toggles, security audit logs, service health diagnostics, dual-corpus dataset approvals, and batch Supreme Court / IndicLegalQA ingestion pipelines.

## 2.4 Scope of This Academic Project Report

This report covers the complete engineering lifecycle of Nyaya AI as observed in repository `d:\NyayaAI`: architectural constraints (`AGENTS.md`), API and MongoDB/Qdrant designs, RAG and Voice AI orchestration, security and RBAC models, dual-corpus dataset governance, automated test verification, live ingestion status, and future roadmap toward commercial readiness.
