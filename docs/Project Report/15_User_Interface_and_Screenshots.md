# Chapter 15 — User Interface and Screenshots

Nyaya AI's React 18 interface (`apps/web/src/pages/`) prioritizes typography hierarchy, deep-navy legal palette accessibility, mobile responsiveness, clear distinction between authoritative statutory citations and exploratory previews, and transparent source attribution panels.

> **Evidence Note:** All figures embedded below are genuine browser screenshots captured during repository E2E validation phases (`P0.11` and `P0.12`) and archived inside [assets/](assets/).

---

## 15.1 Verified Interface Captures

### Figure 15.1 — Ask Legal AI Desktop View with Citation & Source Grounding Panel
Demonstrates the desktop `ChatPage.jsx` workspace displaying retrieved statutory provisions, grounded RAG responses, and `ChatSourcePanel.jsx` citation cards:

![Ask Legal AI Desktop With Source Attribution Panel](assets/NYAYAI_P0_11_BROWSER_E2E_sources.png)

---

### Figure 15.2 — Ask Legal AI Mobile Responsive Viewport
Demonstrates Tailwind v4 responsive layout adaptation for mobile screens:

![Nyaya AI Mobile Responsive Interface](assets/NYAYAI_P0_11_BROWSER_E2E_mobile.png)

---

### Figure 15.3 — Real-Time Voice Assistant Desktop Interface
Demonstrates `VoiceAssistantPage.jsx` with language selector (`English`, `Hindi`, `Marathi`, `Bengali`, `Tamil`, `Telugu`, `Gujarati`), `AudioVisualizer.jsx`, `MicrophoneControl.jsx`, and `LiveTranscript.jsx`:

![Real-Time Voice Assistant Desktop View](assets/NYAYAI_P0_12_VOICE_DESKTOP.png)

---

### Figure 15.4 — Real-Time Voice Assistant Mobile Interface
Demonstrates touch-accessible voice controls and real-time streamed transcript cards on mobile form factors:

![Real-Time Voice Assistant Mobile View](assets/NYAYAI_P0_12_VOICE_MOBILE.png)

---

## 15.2 Additional UI Modules Verified in Source

- **Situation & Judgment Research (`ResearchPage.jsx`)**: Multi-tab UI (`JudgmentSearchTab`, `PrecedentAnalysisTab`, `LegalResearchAssistantTab`, `SituationResearchTab`, `SaveToCaseModal`).
- **Document Forensics (`DocumentsPage.jsx`)**: Upload workflow, processing/OCR badges, FIR/Legal Notice/Contract structured panels, multi-doc comparison matrix, and interactive Document Chat.
- **Case Workspace (`CaseWorkspacePage.jsx`)**: Tabs for Case Overview, Parties, Issues, Evidence, Timeline, Precedents (`CasePrecedentsTab`), and Executive Case Briefs (`CaseIntelligenceTab`).
- **Admin Governance (`AdminPage.jsx` & `KnowledgeBasePanel.jsx`)**: User filtering/role controls, live service health cards, dual-corpus dataset discovery, licence restriction alerts (`RESTRICTED_NON_COMMERCIAL` vs. `APPROVED_WITH_ATTRIBUTION`), and Supreme Court batch ingestion monitor.
- **Preview UI Modules (`PREVIEW_FEATURES`)**: `CitizenHelpPage`, `VirtualCourtroomPage`, `LegalDraftingPage`, and `AcademyPage` display explicit educational/preview status banners clarifying client-side simulation scope.
