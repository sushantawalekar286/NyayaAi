# NyayaAI – Chat & Conversation API Specifications

> **STATUS: LOCKED & VERIFIED (Phase 6 Baseline)**  
> **Base Path**: `/api/v1/chat`  
> **Security**: All endpoints require active authenticated session (`authMiddleware`)

---

## 1. Endpoints Overview

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/chat/conversations` | Authenticated | List conversations for the logged-in user |
| `POST` | `/api/v1/chat/conversations` | Authenticated | Create a new legal research inquiry thread |
| `GET` | `/api/v1/chat/conversations/:convId` | Authenticated | Fetch conversation details and chronological message thread |
| `POST` | `/api/v1/chat/conversations/:convId/messages` | Authenticated | Post query, trigger Python Gemini RAG, persist assistant reply |
| `DELETE` | `/api/v1/chat/conversations/:convId` | Authenticated | Delete conversation thread and its messages |
| `GET` | `/api/v1/chat/vector-status` | Authenticated | Probe Qdrant vector database readiness and collection counts |

---

## 2. Request / Response Contracts

### 2.1 Create Conversation (`POST /api/v1/chat/conversations`)
- **Request Body**:
  ```json
  {
    "title": "BNS 103 Murder Penalties",
    "category": "Criminal BNS",
    "caseId": null
  }
  ```
- **Response `201 Created`**:
  ```json
  {
    "success": true,
    "data": {
      "_id": "6735a123f1a2b3c4d5e6f710",
      "userId": "6735a123f1a2b3c4d5e6f701",
      "title": "BNS 103 Murder Penalties",
      "category": "Criminal BNS",
      "caseId": null,
      "isPinned": false,
      "lastMessageAt": "2026-11-14T17:30:00.000Z",
      "createdAt": "2026-11-14T17:30:00.000Z",
      "updatedAt": "2026-11-14T17:30:00.000Z"
    }
  }
  ```

### 2.2 Send Message & RAG Response (`POST /api/v1/chat/conversations/:convId/messages`)
- **Request Body**:
  ```json
  {
    "content": "What is the punishment for murder under Section 103 of Bharatiya Nyaya Sanhita?"
  }
  ```
- **Response `201 Created`**:
  ```json
  {
    "success": true,
    "data": {
      "userMessage": {
        "_id": "6735a123f1a2b3c4d5e6f711",
        "conversationId": "6735a123f1a2b3c4d5e6f710",
        "sender": "user",
        "content": "What is the punishment for murder under Section 103 of Bharatiya Nyaya Sanhita?",
        "createdAt": "2026-11-14T17:30:01.000Z"
      },
      "assistantMessage": {
        "_id": "6735a123f1a2b3c4d5e6f712",
        "conversationId": "6735a123f1a2b3c4d5e6f710",
        "sender": "assistant",
        "content": "Under Bharatiya Nyaya Sanhita, 2023 (BNS), the applicable law is governed by Section 103...",
        "keyPoints": [
          "Governed by BNS Section 103: Punishment for murder.",
          "Statutorily cross-mapped from Section 302 IPC."
        ],
        "relevantSections": [
          {
            "act": "Bharatiya Nyaya Sanhita, 2023 (BNS)",
            "section": "Section 103",
            "description": "Punishment for murder"
          }
        ],
        "citations": [],
        "sourcesUsed": [
          {
            "chunkId": "chunk_bns_103_0",
            "actName": "Bharatiya Nyaya Sanhita, 2023",
            "actShortCode": "BNS",
            "sectionNumber": "103",
            "sectionHeading": "Punishment for murder",
            "sourceFile": "data/legal-corpus/raw/bns.pdf",
            "pageNumber": 45,
            "relevanceScore": 0.95,
            "isVerified": true,
            "retrievalType": "lexical_exact_section",
            "isSemanticVector": false,
            "semanticSearchStatus": "service_unavailable"
          }
        ],
        "disclaimer": "NyayaAI provides legal intelligence and research assistance, not formal legal counsel.",
        "tokenUsage": 240,
        "createdAt": "2026-11-14T17:30:02.000Z"
      }
    }
  }
  ```

  `retrievalType` distinguishes lexical, vector, hybrid, and test-only mock retrieval.
  `semanticSearchStatus` reports the semantic capability status separately; an exact
  local statutory match remains lexical when Qdrant is unavailable. `isVerified`
  indicates local source-grounding checks, not independent verification against an
  official gazette or court record.
