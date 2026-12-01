# NyayaAI – Phase 7 API Contracts: Case Law Research & Precedent Analysis

> **STATUS: LOCKED API SPECIFICATION**  
> **API Version**: `v1` • **Base Path**: `/api/v1/judgments`  
> **Public Gateway**: Node.js Express Server (:5000)  
> **Internal AI Engine**: Python FastAPI Microservice (:8000)  

---

## 1. Overview & Authentication

All public client requests MUST enter via the Node.js API Gateway (`/api/v1/judgments/*`) with an `Authorization: Bearer <JWT>` header.
Node.js validates user authenticity and RBAC (`Citizen`, `Law Student`, `Lawyer`, `Admin`), enforces rate limits, queries MongoDB, and calls Python FastAPI via server-to-server HTTP using `X-AI-Service-Secret`.

---

## 2. Public API Endpoints (`/api/v1/judgments`)

### 2.1 Lexical & Filtered Judgment Search
- **Endpoint**: `GET /api/v1/judgments/search`
- **Access**: Authenticated
- **Query Parameters**:
  - `q`: Search keywords / free text query.
  - `caseName`: Case name substring (case-insensitive).
  - `court`: Exact court name (e.g. `'Supreme Court of India'`, `'High Court of Delhi'`).
  - `bench`: Judge / bench member name.
  - `caseNumber`: Case / petition number.
  - `citation`: Neutral or official citation (e.g. `2017 INSC 644`, `(2017) 10 SCC 1`).
  - `act`: Act name (e.g. `BNS 2023`, `IPC 1860`, `Constitution of India`).
  - `section`: Section or Article number (e.g. `103`, `21`, `482`).
  - `yearFrom`: Minimum judgment year (e.g. `2010`).
  - `yearTo`: Maximum judgment year (e.g. `2024`).
  - `classification`: Precedent status filter (`binding`, `persuasive`, `distinguishable`, `overruled`).
  - `page`: Page number (default: 1).
  - `limit`: Items per page (default: 20, max: 100).
- **Response Shape (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "judgments": [
        {
          "_id": "6735a123f1a2b3c4d5e6f717",
          "caseName": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
          "court": "Supreme Court of India",
          "neutralCitation": "2017 INSC 644",
          "officialCitation": "(2017) 10 SCC 1",
          "judgmentDate": "2017-08-24T00:00:00.000Z",
          "benchMembers": ["J.S. Khehar, CJI", "J. Chelameswar", "S.A. Bobde", "R.K. Agrawal", "R.F. Nariman", "A.M. Sapre", "D.Y. Chandrachud", "S.K. Kaul", "S.A. Nazeer"],
          "decisionOutcome": "Writ Petition Allowed; Right to Privacy declared a fundamental right",
          "ratioDecidendi": "The right to privacy is protected as an intrinsic part of the right to life and personal liberty under Article 21 and as a part of the freedoms guaranteed by Part III of the Constitution.",
          "statutoryProvisionsCited": [
            "Constitution of India: Article 21",
            "Constitution of India: Article 14",
            "Constitution of India: Article 19"
          ],
          "precedentClassification": "binding",
          "verificationStatus": "VERIFIED"
        }
      ],
      "pagination": {
        "page": 1,
        "limit": 20,
        "total": 1,
        "pages": 1
      }
    },
    "message": "Judgments retrieved successfully"
  }
  ```

---

### 2.2 Get Detailed Judgment by ID
- **Endpoint**: `GET /api/v1/judgments/:id`
- **Access**: Authenticated
- **Response Shape (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "judgment": {
        "_id": "6735a123f1a2b3c4d5e6f717",
        "caseName": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
        "court": "Supreme Court of India",
        "neutralCitation": "2017 INSC 644",
        "officialCitation": "(2017) 10 SCC 1",
        "caseNumber": "Writ Petition (Civil) No. 494 of 2012",
        "judgmentDate": "2017-08-24T00:00:00.000Z",
        "benchMembers": ["J.S. Khehar, CJI", "J. Chelameswar", "D.Y. Chandrachud"],
        "facts": "Challenge to the constitutional validity of the Aadhaar biometric identification scheme...",
        "issues": [
          "Whether the Constitution of India recognizes a fundamental right to privacy",
          "Whether M.P. Sharma (1954) and Kharak Singh (1962) correctly held privacy is not a fundamental right"
        ],
        "courtReasoning": "Privacy is not an independent right but an essential facet of human dignity and liberty...",
        "decisionOutcome": "Reference answered affirmatively; Privacy upheld under Part III",
        "ratioDecidendi": "The right to privacy is protected as an intrinsic part of the right to life and personal liberty under Article 21...",
        "statutoryProvisionsCited": ["Constitution of India: Article 21", "Constitution of India: Article 14"],
        "precedentsCited": [
          {
            "caseName": "M.P. Sharma v. Satish Chandra",
            "citation": "AIR 1954 SC 300",
            "treatment": "overruled",
            "relevanceNote": "Overruled to the extent it held privacy is not guaranteed by the Constitution."
          },
          {
            "caseName": "Kharak Singh v. State of U.P.",
            "citation": "AIR 1963 SC 1295",
            "treatment": "overruled",
            "relevanceNote": "Overruled regarding the non-existence of a right to privacy."
          }
        ],
        "authoritativeParagraphs": [
          {
            "paraNumber": 18,
            "text": "Privacy postulates the reservation of a private space for the individual..."
          }
        ],
        "precedentClassification": "binding",
        "verificationStatus": "VERIFIED"
      }
    }
  }
  ```

---

### 2.3 Semantic Vector Judgment Search
- **Endpoint**: `POST /api/v1/judgments/semantic-search`
- **Access**: Authenticated
- **Request Body**:
  ```json
  {
    "query": "Is right to privacy protected under personal liberty and dignity?",
    "court": "Supreme Court of India",
    "limit": 10
  }
  ```
- **Response Shape (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "retrievalMode": "SEMANTIC_DENSE",
      "results": [
        {
          "chunkId": "chunk_insc_2017_644_para_18",
          "judgmentId": "6735a123f1a2b3c4d5e6f717",
          "caseName": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
          "court": "Supreme Court of India",
          "officialCitation": "(2017) 10 SCC 1",
          "score": 0.892,
          "paraNumber": 18,
          "chunkText": "Privacy postulates the reservation of a private space for the individual...",
          "statutoryProvisions": ["Constitution of India: Article 21"],
          "precedentClassification": "binding",
          "verificationStatus": "VERIFIED"
        }
      ]
    }
  }
  ```

---

### 2.4 Structured Precedent Finder
- **Endpoint**: `POST /api/v1/judgments/precedent-finder`
- **Access**: Authenticated
- **Request Body**:
  ```json
  {
    "legalIssue": "Guidelines for grant of bail and compliance with Section 41A CrPC / Section 35 BNSS",
    "courtFilter": "Supreme Court of India",
    "statuteFilter": "BNSS 2023",
    "maxResults": 5
  }
  ```
- **Response Shape (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "analyzedIssue": "Bail guidelines and mandatory notice of appearance prior to arrest",
      "precedents": [
        {
          "judgmentId": "6735a123f1a2b3c4d5e6f718",
          "caseName": "Satender Kumar Antil v. Central Bureau of Investigation",
          "court": "Supreme Court of India",
          "officialCitation": "(2022) 10 SCC 51",
          "judgmentDate": "2022-07-11T00:00:00.000Z",
          "classification": "binding",
          "relevanceExplanation": "Lays down definitive guidelines on categories of offenses for bail and mandates strict compliance with Section 41/41A CrPC (now Sections 35/35(3) BNSS).",
          "ratioDecidendi": "Non-compliance with arrest guidelines entitles the accused to bail without custodial detention.",
          "supportingParagraphs": [
            {
              "paraNumber": 26,
              "text": "The arrest of an accused person cannot be made routine or automatic merely because a cognizable offense is alleged..."
            }
          ],
          "statutoryProvisions": ["CrPC 1973: Section 41A", "BNSS 2023: Section 35(3)"],
          "benchStrength": 2
        }
      ]
    }
  }
  ```

---

### 2.5 Side-by-Side Judgment Comparison
- **Endpoint**: `POST /api/v1/judgments/compare`
- **Access**: Authenticated
- **Request Body**:
  ```json
  {
    "judgmentId1": "6735a123f1a2b3c4d5e6f717",
    "judgmentId2": "6735a123f1a2b3c4d5e6f719",
    "issueContext": "Recognition and constitutional scope of personal privacy"
  }
  ```
- **Response Shape (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "comparisonMatrix": {
        "judgment1": {
          "id": "6735a123f1a2b3c4d5e6f717",
          "caseName": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
          "court": "Supreme Court of India",
          "benchStrength": 9,
          "judgmentDate": "2017-08-24",
          "status": "binding",
          "ratioSummary": "Privacy is a fundamental right emanating from Article 21.",
          "statutesCited": ["Article 21", "Article 14"]
        },
        "judgment2": {
          "id": "6735a123f1a2b3c4d5e6f719",
          "caseName": "M.P. Sharma v. Satish Chandra",
          "court": "Supreme Court of India",
          "benchStrength": 8,
          "judgmentDate": "1954-03-15",
          "status": "overruled",
          "ratioSummary": "No fundamental right to privacy in the context of search and seizure.",
          "statutesCited": ["Article 20(3)", "Article 19(1)(f)"]
        },
        "comparativeAnalysis": {
          "hierarchyEffect": "Puttaswamy (9-Judge Bench) expressly overruled M.P. Sharma (8-Judge Bench) on the question of privacy under Part III.",
          "substantiveDifference": "While M.P. Sharma held the Indian Constitution did not contemplate an autonomous right to privacy, Puttaswamy established privacy as intrinsic to personal dignity.",
          "governingAuthority": "Justice K.S. Puttaswamy is the prevailing binding law under Article 141 of the Constitution."
        }
      }
    }
  }
  ```

---

### 2.6 Statute-to-Case Linking
- **Endpoint**: `GET /api/v1/judgments/by-statute`
- **Access**: Authenticated
- **Query Parameters**:
  - `act`: Full or short statute title (e.g. `BNSS 2023`, `CrPC 1973`, `BNS 2023`, `IPC 1860`, `Constitution of India`).
  - `section`: Section or Article number (e.g. `35`, `41A`, `103`, `302`, `21`).
- **Response Shape (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "targetStatute": {
        "act": "BNSS 2023",
        "section": "Section 35",
        "historicalEquivalent": "CrPC 1973: Section 41"
      },
      "precedents": [
        {
          "judgmentId": "6735a123f1a2b3c4d5e6f718",
          "caseName": "Satender Kumar Antil v. CBI",
          "officialCitation": "(2022) 10 SCC 51",
          "relationship": "Interprets predecessor statutory provision CrPC Section 41A, applicable by statutory continuity to BNSS Section 35(3)",
          "ratioDecidendi": "Mandatory notice of appearance must precede arrest for offenses punishable up to 7 years.",
          "classification": "binding"
        }
      ]
    }
  }
  ```

---

## 3. Internal Node.js to Python FastAPI Endpoints (`/api/v1/internal/judgments`)

Requires header: `X-AI-Service-Secret: <AI_SERVICE_SECRET>`.

### 3.1 `POST /api/v1/internal/judgments/search`
- **Purpose**: Semantic vector search against `legal_judgment_chunks` in Qdrant.
- **Request**:
  ```json
  {
    "query": "Right to privacy under personal liberty",
    "court": "Supreme Court of India",
    "limit": 10
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "mode": "SEMANTIC_DENSE",
    "results": [ ... ]
  }
  ```

### 3.2 `POST /api/v1/internal/judgments/analyze`
- **Purpose**: Structural decomposition of raw judgment text into facts, issues, reasoning, ratio, obiter, and cited precedents.
- **Request**:
  ```json
  {
    "judgmentId": "6735a123f1a2b3c4d5e6f717",
    "text": "Full or excerpted text of judgment..."
  }
  ```
- **Response**: Structured JSON containing legal issues, party contentions, judicial ratio, obiter dicta, and extracted precedent citations.
