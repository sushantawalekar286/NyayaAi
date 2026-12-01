# NyayaAI — Phase 8 API Contracts Specification
## Legal Document Intelligence & Analysis Endpoints

> **STATUS: LOCKED FOR PHASE 8 IMPLEMENTATION**  
> **PREFIX: `/api/v1/documents` (Public Node.js API Gateway)**  
> **INTERNAL PREFIX: `/api/v1/internal/documents` (Python AI Service on `:8000`)**

---

## 1. Node.js Public API Gateway (`/api/v1/documents/*`)

All routes require standard JWT authentication (`Authorization: Bearer <token>`).

### 1.1 `POST /api/v1/documents/upload`
Uploads a legal document file directly or via Base64 JSON.
- **Request Formats**:
  1. `multipart/form-data`:
     - File part: **Must be named `file`** (exactly one file part permitted).
     - Form fields: `documentCategory` (optional enum), `caseId` (optional MongoDB ObjectId).
     - Restrictions:
       - File part name must strictly be `file`. Unexpected file field names reject with `400 INVALID_FILE_FIELD`.
       - Multiple file parts reject with `400 MULTIPLE_FILES_REJECTED`.
       - Missing file part rejects with `400 MISSING_FILE`.
  2. `application/json` (Base64 encoded):
     - `fileName`: string (e.g. `"affidavit.pdf"`)
     - `fileData` / `fileBase64`: Base64 string
     - `mimeType`: string (`application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `application/msword`, `text/plain`)
     - `documentCategory`: string (optional)
     - `caseId`: string (optional)
- **Size Boundary & Rejection**:
  - Maximum upload size: **25 MB** (26,214,400 bytes).
  - Oversized payloads return **`413 Payload Too Large`** with `{ success: false, error: { code: 'FILE_TOO_LARGE', message: '...' } }`.
- **Duplicate Prevention & Database Index**:
  - Guarded by server-enforced unique compound index `{ ownerId: 1, sha256Hash: 1 }`.
  - Duplicate uploads by the same user (sequential or concurrent) return **`409 Conflict`** with:
    ```json
    {
      "success": false,
      "error": {
        "code": "DUPLICATE_DOCUMENT",
        "message": "A document with identical SHA-256 hash already exists in your workspace."
      },
      "data": {
        "existingDocumentId": "6735a123f1a2b3c4d5e6f707"
      }
    }
    ```
- **Format Support Policy**:
  - Storage: `.pdf`, `.docx`, `.doc`, `.txt`.
  - Step 4 Text Extraction & AI Analysis: Strictly `.pdf`, `.docx`, and `.txt`. Legacy binary `.doc` files are stored securely for archiving, but return `UNSUPPORTED_EXTRACTION_FORMAT` when extraction is triggered.
- **Response `201 Created`**:
```json
{
  "success": true,
  "data": {
    "document": {
      "_id": "6735a123f1a2b3c4d5e6f707",
      "fileName": "Rental_Agreement_Indiranagar.pdf",
      "fileSizeBytes": 1420500,
      "mimeType": "application/pdf",
      "sha256Hash": "a1b2c3d4...",
      "documentCategory": "Agreement",
      "status": "uploaded",
      "createdAt": "2026-11-15T08:00:00.000Z"
    }
  },
  "message": "Document uploaded successfully and ready for processing"
}
```

### 1.2 `GET /api/v1/documents`
Lists all documents owned by the authenticated user (or associated with authorized cases).
- **Query Params**:
  - `category` (optional, filter by category: FIR, Legal notice, Contract, etc.)
  - `status` (optional: uploaded, processing, analyzed, failed)
  - `caseId` (optional)
  - `page` (default: 1), `limit` (default: 20)
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documents": [ ... ],
    "total": 5,
    "page": 1,
    "limit": 20
  }
}
```

### 1.3 `GET /api/v1/documents/:documentId`
Retrieves metadata and processing status for an authorized document.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "document": {
      "_id": "6735a123f1a2b3c4d5e6f707",
      "fileName": "Notice_Under_Section_138_NI_Act.pdf",
      "mimeType": "application/pdf",
      "pageCount": 4,
      "paragraphCount": 18,
      "status": "analyzed",
      "ocrStatus": "NOT_REQUIRED",
      "isScanned": false,
      "analysisStatus": "completed"
    }
  }
}
```

### 1.4 `GET /api/v1/documents/:documentId/download`
Downloads raw binary file directly from private storage (enforcing strict ownership and case permissions).
- **Headers Returned**:
  - `Content-Type: <mimeType>`
  - `Content-Disposition: attachment; filename="<fileName>"`
  - `Content-Length: <fileSizeBytes>`
- **Response `200 OK`**: Binary stream.
- **Errors**: `401 Unauthorized`, `403 Forbidden` (Anti-IDOR protection), `404 Not Found`.

### 1.5 `GET /api/v1/documents/:documentId/download-url`
Generates a 15-minute temporary download URL for client-side viewing.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "downloadUrl": "https://storage.nyaya-ai.internal/...",
    "expiresAt": "2026-11-15T08:45:00.000Z",
    "fileName": "Rental_Agreement.pdf",
    "mimeType": "application/pdf"
  }
}
```

### 1.6 `DELETE /api/v1/documents/:documentId`
Securely removes a document, its vector points from Qdrant, and its analysis records.
- **Response `200 OK`**:
```json
{
  "success": true,
  "message": "Document, vector indexes, and analysis history securely deleted."
}
```

### 1.5 `POST /api/v1/documents/:documentId/process`
Triggers multi-format text extraction, structure parsing, scanned page detection, and paragraph segmentation.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "status": "analyzed",
    "format": "PDF",
    "pageCount": 4,
    "paragraphCount": 18,
    "tableCount": 0,
    "extractedTextLength": 3200,
    "segmentCount": 8,
    "isScanned": false,
    "ocrStatus": "NOT_REQUIRED",
    "processingDurationMs": 142
  },
  "message": "Document processed and text extracted successfully"
}
```
- **Response `409 Conflict`**: If document is currently processing (`code: "DOCUMENT_ALREADY_PROCESSING"`).
- **Response `422 Unprocessable Entity`**: If scanned without OCR (`code: "OCR_ENGINE_NOT_CONFIGURED"`) or legacy DOC (`code: "UNSUPPORTED_EXTRACTION_FORMAT"`).

### 1.6 `GET /api/v1/documents/:documentId/processing-status`
Retrieves live processing progress and status metrics for an authorized document.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "fileName": "Commercial_Agreement.docx",
    "status": "analyzed",
    "processingProgress": 100,
    "isScanned": false,
    "ocrStatus": "NOT_REQUIRED",
    "pageCount": 2,
    "paragraphCount": 8,
    "extractedTextLength": 620,
    "errorMessage": null,
    "updatedAt": "2026-11-15T10:15:00.000Z"
  },
  "message": "Document processing status retrieved"
}
```

### 1.7 `GET /api/v1/documents/:documentId/extraction`
Retrieves complete extraction artifact including structured pages, paragraphs, tables, and retrieval segments.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "fileName": "Commercial_Agreement.docx",
    "format": "DOCX",
    "pageCount": 2,
    "paragraphCount": 8,
    "tableCount": 1,
    "extractedTextLength": 620,
    "segmentCount": 2,
    "isScanned": false,
    "ocrStatus": "NOT_REQUIRED",
    "status": "analyzed",
    "pages": [],
    "paragraphs": [
      {
        "paragraphIndex": 0,
        "pageNumber": 1,
        "type": "heading",
        "style": "Heading1",
        "text": "NON-DISCLOSURE AGREEMENT",
        "charCount": 24
      }
    ],
    "tables": [
      {
        "tableIndex": 0,
        "rowCount": 3,
        "columnCount": 2,
        "preview": "Party | Jurisdiction..."
      }
    ],
    "segments": [
      {
        "chunkIndex": 0,
        "pageNumber": 1,
        "startParagraph": 0,
        "endParagraph": 3,
        "charCount": 350,
        "text": "..."
      }
    ]
  },
  "message": "Document extraction retrieved successfully"
}
```

### 1.8 `GET /api/v1/documents/ocr-status`
Returns environment OCR engine capability and installation status.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "available": false,
    "status": "NOT_CONFIGURED",
    "ocrStatus": "NOT_CONFIGURED",
    "engine": null,
    "binary_path": null,
    "pytesseract_installed": false,
    "supported_languages": [],
    "message": "OCR engine (Tesseract) is not detected in environment. Image-only pages cannot be transcribed without OCR binaries."
  },
  "message": "OCR engine capability status retrieved"
}
```

### 1.9 `POST /api/v1/documents/:documentId/classify`
Classifies an extracted legal document and extracts structured metadata with field provenance.
- **Precondition**: Document must have been extracted via Step 4 (`${storageKey}.extraction.json` present). If not extracted, returns `400 Bad Request` with `code: "DOCUMENT_NOT_EXTRACTED"`.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "classification": {
      "documentType": "FIR",
      "documentCategory": "CRIMINAL",
      "subcategory": "POLICE_RECORD",
      "confidence": 0.95,
      "classificationMethod": "RULE_BASED",
      "alternativeTypes": [],
      "reasoning": [
        "Document header contains First Information Report declaration",
        "Contains Police Station identification"
      ],
      "status": "CLASSIFIED"
    },
    "commonMetadata": {
      "documentTitle": {
        "value": "FIRST INFORMATION REPORT",
        "confidence": 0.95,
        "source": { "pageNumber": 1, "paragraphIndex": 0, "evidence": "FIRST INFORMATION REPORT" },
        "extractionMethod": "RULE_BASED"
      },
      "caseNumber": {
        "value": "0124/2024",
        "confidence": 0.96,
        "source": { "pageNumber": 1, "paragraphIndex": 1, "evidence": "FIR No. 0124/2024" },
        "extractionMethod": "RULE_BASED"
      }
    },
    "categoryMetadata": {
      "firNumber": {
        "value": "0124/2024",
        "confidence": 0.96,
        "source": { "pageNumber": 1, "paragraphIndex": 1, "evidence": "FIR No. 0124/2024" },
        "extractionMethod": "RULE_BASED"
      },
      "policeStation": {
        "value": "Vasant Kunj",
        "confidence": 0.93,
        "source": { "pageNumber": 1, "paragraphIndex": 1, "evidence": "Police Station Vasant Kunj" },
        "extractionMethod": "RULE_BASED"
      }
    },
    "legalReferences": [
      {
        "referenceText": "Section 379 of IPC",
        "actName": "Indian Penal Code, 1860",
        "actShortCode": "IPC",
        "sectionNumber": "379",
        "subSection": null,
        "isHistorical": true,
        "pageNumber": 1,
        "paragraphIndex": 4,
        "confidence": 0.96
      }
    ],
    "documentCategory": "FIR",
    "processedAt": "2026-11-15T10:30:00.000Z"
  },
  "message": "Document classified and metadata extracted successfully"
}
```

### 1.10 `GET /api/v1/documents/:documentId/classification`
Retrieves lightweight persisted classification summary from MongoDB document model.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "classification": {
      "status": "COMPLETED",
      "documentType": "FIR",
      "documentCategory": "CRIMINAL",
      "subcategory": "POLICE_RECORD",
      "confidence": 0.95,
      "classificationStatus": "CLASSIFIED",
      "classifiedAt": "2026-11-15T10:30:00.000Z",
      "hasMetadata": true,
      "hasLegalReferences": true
    },
    "documentCategory": "FIR"
  },
  "message": "Document classification retrieved successfully"
}
```

### 1.11 `GET /api/v1/documents/:documentId/metadata`
Retrieves full extracted metadata artifact including common attributes, category attributes, and field-level provenance from private object storage (`.intelligence.json`).
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "fileName": "police_fir_0124.pdf",
    "documentCategory": "FIR",
    "classification": { ... },
    "commonMetadata": { ... },
    "categoryMetadata": { ... },
    "legalReferences": [ ... ],
    "processedAt": "2026-11-15T10:30:00.000Z",
    "processingDurationMs": 85
  },
  "message": "Document metadata retrieved successfully"
}
```

### 1.12 `POST /api/v1/documents/:documentId/summarize`
Generates an AI-powered, source-grounded structured legal document summary using Google Gemini (`gemini-3.8-flash`).
- **Preconditions**:
  - Document extraction (Step 4) must be completed (`status: "analyzed"`). If not, returns `400 Bad Request` with `DOCUMENT_NOT_EXTRACTED`.
  - Scanned documents with no OCR available are rejected with `422 Unprocessable Entity` (`SCANNED_DOCUMENT_REQUIRES_OCR`).
  - Text must not be empty.
  - Concurrency guard: Rejects concurrent summarization requests with `409 Conflict` (`SUMMARY_ALREADY_IN_PROGRESS`).
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "executiveSummary": "First Information Report No. 0124/2024 registered at Vasant Kunj Police Station on 10/05/2024 concerning alleged motorcycle theft...",
    "sections": [
      {
        "sectionTitle": "Incident Details",
        "content": "On 09/05/2024 at 10:00 PM, a motorcycle was reported stolen outside the complainant's residence.",
        "keyPoints": ["Theft occurred at night", "Motorcycle parked outside residence"],
        "pageReferences": [1],
        "validationStatus": "SUPPORTED"
      }
    ],
    "importantFacts": [
      {
        "statement": "On 09/05/2024 at 10:00 PM, the accused stole a motorcycle parked outside the residence.",
        "factType": "ALLEGATION",
        "pageNumber": 1,
        "paragraphIndex": 5,
        "evidence": "Alleged that on 09/05/2024 at 10:00 PM, the accused stole a motorcycle parked outside the residence.",
        "confidence": 0.95,
        "validationStatus": "SUPPORTED"
      }
    ],
    "partiesInvolved": [
      {
        "name": "Ramesh Kumar",
        "role": "COMPLAINANT",
        "description": "Son of Mohan Lal, residing at Vasant Kunj",
        "pageNumber": 1,
        "paragraphIndex": 3,
        "evidence": "Complainant: Ramesh Kumar",
        "validationStatus": "SUPPORTED"
      }
    ],
    "timeline": [
      {
        "date": "09/05/2024",
        "event": "Motorcycle stolen from outside complainant's residence",
        "significance": "Date and time of alleged offence",
        "pageNumber": 1,
        "paragraphIndex": 5,
        "evidence": "on 09/05/2024 at 10:00 PM",
        "validationStatus": "SUPPORTED"
      }
    ],
    "legalProvisions": [
      {
        "section": "379",
        "act": "Indian Penal Code, 1860",
        "actShortCode": "IPC",
        "description": "Punishment for theft",
        "isHistorical": true,
        "pageNumber": 1,
        "paragraphIndex": 6,
        "evidence": "Section 379 IPC",
        "validationStatus": "SUPPORTED"
      }
    ],
    "keyObligationsOrDemands": [],
    "unclearOrMissingInformation": [],
    "status": "completed",
    "generationMode": "GEMINI",
    "modelUsed": "gemini-3.8-flash",
    "isLiveGenerated": true,
    "geminiSuccess": true,
    "fallbackReason": null,
    "overallConfidence": 0.92,
    "coverage": {
      "totalCharacters": 640,
      "totalParagraphs": 7,
      "totalPages": 1,
      "processedPages": 1,
      "processedSegments": 1,
      "totalSegments": 1,
      "coveragePercentage": 100.0,
      "unprocessedPages": []
    },
    "disclaimer": "This AI-generated legal document summary is for informational and educational purposes only and does not constitute formal legal advice...",
    "generatedAt": "2026-11-15T11:00:00.000Z",
    "summaryVersion": 1
  },
  "message": "Document summarized successfully"
}
```

### 1.13 `GET /api/v1/documents/:documentId/summary`
Retrieves the persisted document summary artifact from private object storage (`.summary.json`).
- **Response `200 OK`**: Returns the complete summary payload.
- **Errors**: `404 Not Found` (`SUMMARY_NOT_FOUND`) if summary has not been generated yet.

### 1.14 `GET /api/v1/documents/:documentId/summary/status`
Retrieves lightweight summary status, version, and coverage metrics from MongoDB document record.
- **Status Values**: Strictly one of `pending`, `processing`, `completed`, `partial`, `failed`. (A summary with incomplete page or segment coverage is strictly marked `partial`, never `completed`).
- **Generation Mode**: `GEMINI` or `DETERMINISTIC_FALLBACK`.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "status": "completed",
    "summaryVersion": 1,
    "generationMode": "GEMINI",
    "model": "gemini-3.8-flash",
    "fallbackReason": null,
    "isLiveGenerated": true,
    "geminiSuccess": true,
    "coveragePercentage": 100.0,
    "processedPageCount": 1,
    "totalPageCount": 1,
    "hasArtifact": true,
    "generatedAt": "2026-11-15T11:00:00.000Z",
    "completedAt": "2026-11-15T11:00:01.000Z"
  },
  "message": "Document summary status retrieved"
}
```

### 1.15 `POST /api/v1/documents/:documentId/summary/retry`
Re-runs AI document summarization, safely resetting any prior error state and incrementing `summaryVersion`.
- **Response `200 OK`**: Returns refreshed summary payload with incremented `summaryVersion`.

### 1.16 `POST /api/v1/documents/:documentId/fir-analysis`
Performs deep, structured, source-grounded analysis of First Information Reports (FIRs) and police complaints.
- **Preconditions**:
  - Valid user authentication and document ownership/case access authorization (401/403).
  - Document text extraction must be completed (`.extraction.json` exists; otherwise 400 `DOCUMENT_NOT_EXTRACTED`).
  - Scanned PDF requires completed OCR (otherwise 422 `SCANNED_DOCUMENT_REQUIRES_OCR`).
  - Document category eligibility: Non-FIR/complaint documents rejected with 422 `DOCUMENT_TYPE_NOT_SUPPORTED`.
  - Concurrency guard: Concurrent analysis rejected with 409 `FIR_ANALYSIS_ALREADY_IN_PROGRESS`.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "firAnalysis": {
      "documentId": "6735a123f1a2b3c4d5e6f707",
      "status": "completed",
      "generationMode": "GEMINI",
      "modelUsed": "gemini-3.8-flash",
      "fallbackReason": null,
      "isLiveGenerated": true,
      "geminiSuccess": true,
      "firIdentification": {
        "firNumber": "102/2024",
        "registrationDate": "2024-05-10",
        "registrationTime": "14:30",
        "policeStation": "Vasant Kunj North",
        "district": "South West",
        "state": "Delhi",
        "investigatingOfficer": "SI Rajesh Kumar",
        "incidentDate": "2024-05-09",
        "incidentTime": "21:00",
        "incidentLocation": "Near Vasant Kunj Sector C Market",
        "policeJurisdiction": "Vasant Kunj PS",
        "documentLanguage": "English",
        "sourceCoordinates": {
          "firNumber": { "pageNumber": 1, "paragraphIndex": 0, "evidence": "FIR No. 102/2024", "validationStatus": "SUPPORTED" }
        }
      },
      "peopleInvolved": [
        {
          "name": "Amit Sharma",
          "role": "COMPLAINANT",
          "identifyingInfo": "Resident of Flat 42, Vasant Kunj",
          "relationshipToCase": "Victim and Informant",
          "isAccusedProvenGuilty": false,
          "confidence": 0.95,
          "validationStatus": "SUPPORTED",
          "source": { "pageNumber": 1, "paragraphIndex": 1, "evidence": "Complainant: Amit Sharma", "validationStatus": "SUPPORTED" }
        },
        {
          "name": "Vikram Singh",
          "role": "ACCUSED",
          "identifyingInfo": "Known associate",
          "relationshipToCase": "Named Accused",
          "isAccusedProvenGuilty": false,
          "confidence": 0.92,
          "validationStatus": "SUPPORTED",
          "source": { "pageNumber": 1, "paragraphIndex": 2, "evidence": "Accused named Vikram Singh", "validationStatus": "SUPPORTED" }
        }
      ],
      "allegations": [
        {
          "allegationId": "alg-1",
          "description": "Allegation of physical assault and theft of mobile phone.",
          "allegationType": "THEFT_AND_ASSAULT",
          "accusedMentioned": ["Vikram Singh"],
          "injuriesReported": "Laceration on right forehead",
          "propertyAffected": "Apple iPhone 14 Pro",
          "motiveStated": "Prior personal dispute",
          "isProvenFact": false,
          "confidence": 0.94,
          "validationStatus": "SUPPORTED",
          "source": { "pageNumber": 1, "paragraphIndex": 2, "evidence": "snatched mobile phone", "validationStatus": "SUPPORTED" }
        }
      ],
      "timeline": [ ... ],
      "witnesses": [ ... ],
      "evidenceAndMaterials": [ ... ],
      "legalProvisions": [
        {
          "statute": "Indian Penal Code",
          "statuteShortCode": "IPC",
          "sectionNumber": "379",
          "sectionTitle": "Punishment for theft",
          "bailableStatus": "NON_BAILABLE",
          "cognizableStatus": "COGNIZABLE",
          "compoundableStatus": "NON_COMPOUNDABLE",
          "isHistorical": true,
          "modernSuccessor": "Section 303(2) BNS",
          "source": { "pageNumber": 1, "paragraphIndex": 0, "evidence": "U/s 379 IPC", "validationStatus": "SUPPORTED" }
        }
      ],
      "investigationDetails": [ ... ],
      "completenessAnalysis": [
        {
          "element": "FIR_NUMBER",
          "status": "PRESENT",
          "notes": "FIR No. 102/2024 recorded.",
          "source": { "pageNumber": 1, "paragraphIndex": 0, "evidence": "FIR No. 102/2024", "validationStatus": "SUPPORTED" }
        }
      ],
      "potentialInconsistencies": [],
      "coverage": {
        "processedPages": 1,
        "totalPages": 1,
        "coveragePercentage": 100.0
      }
    },
    "firAnalysisStatus": {
      "status": "completed",
      "analysisVersion": 1,
      "generationMode": "GEMINI",
      "model": "gemini-3.8-flash",
      "coveragePercentage": 100.0,
      "hasArtifact": true
    }
  },
  "message": "FIR deep analysis completed successfully"
}
```

### 1.17 `GET /api/v1/documents/:documentId/fir-analysis`
Retrieves the full persisted FIR analysis artifact from private object storage (`.fir-analysis.json`).
- **Response `200 OK`**: Returns full analysis payload.
- **Errors**: `404 Not Found` (`FIR_ANALYSIS_NOT_FOUND`) if FIR analysis has not been performed yet.

### 1.18 `GET /api/v1/documents/:documentId/fir-analysis/status`
Retrieves lightweight FIR analysis status and coverage metrics from MongoDB document record.
- **Status Values**: Strictly one of `pending`, `processing`, `completed`, `partial`, `failed`.
- **Response `200 OK`**: Returns `{ documentId, firAnalysisStatus }`.

### 1.19 `POST /api/v1/documents/:documentId/fir-analysis/retry`
Re-runs FIR analysis, safely resetting prior state and incrementing `analysisVersion`.
- **Response `200 OK`**: Returns refreshed FIR analysis payload with incremented `analysisVersion`.

### 1.20 `POST /api/v1/documents/:documentId/legal-notice-analysis`
Performs deep, structured, source-grounded analysis of Legal Notices and Legal Notice Replies.
- **Preconditions**:
  - Valid user authentication and document ownership/case access authorization (401/403).
  - Document text extraction must be completed (`.extraction.json` exists; otherwise 400 `DOCUMENT_NOT_EXTRACTED`).
  - Scanned PDF requires completed OCR (otherwise 422 `SCANNED_DOCUMENT_REQUIRES_OCR`).
  - Document category must be eligible for Legal Notice analysis (incompatible types like leases, contracts, FIRs rejected with 422 `DOCUMENT_TYPE_NOT_SUPPORTED`).
  - Concurrency guard: Only one analysis job per document at a time (409 `LEGAL_NOTICE_ANALYSIS_ALREADY_IN_PROGRESS`).
- **Request Body (Optional)**:
```json
{
  "isReply": false,
  "originalNoticeDocumentId": "6735a123f1a2b3c4d5e6f710",
  "options": {}
}
```
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f710",
    "legalNoticeAnalysis": {
      "documentId": "6735a123f1a2b3c4d5e6f710",
      "status": "completed",
      "generationMode": "GEMINI",
      "modelUsed": "gemini-2.5-pro",
      "fallbackReason": null,
      "isLiveGenerated": true,
      "geminiSuccess": true,
      "noticeIdentification": {
        "title": "LEGAL NOTICE FOR RECOVERY OF DUES",
        "noticeDate": "2024-03-15",
        "sender": "ABC Enterprises Pvt Ltd",
        "recipient": "XYZ Logistics Ltd",
        "advocateName": "Advocate R. K. Sharma",
        "advocateEnrollment": "D/1234/2010",
        "referenceNumber": "LN/2024/089",
        "modeOfService": "SPEED_POST",
        "deliveryDate": null,
        "documentLanguage": "English",
        "noticeType": "DEMAND_NOTICE",
        "sourceCoordinates": {}
      },
      "parties": [],
      "subjectAndBackground": { "disputeOverview": "..." },
      "claims": [],
      "demands": [],
      "deadlines": [],
      "financialClaims": [],
      "legalReferences": [],
      "threatenedConsequences": [],
      "evidenceAndMaterials": [],
      "timeline": [],
      "replyDetails": null,
      "replyComparisons": [],
      "completenessAnalysis": [],
      "potentialInconsistencies": [],
      "coverage": {
        "processedPages": 4,
        "totalPages": 4,
        "processedParagraphs": 28,
        "totalParagraphs": 28,
        "processedSegments": 1,
        "totalSegments": 1,
        "coveragePercentage": 100
      },
      "disclaimer": "NyayaAI provides document-based legal information and analysis, not a legal opinion. Statements in a legal notice are claims made by the sender and are not independently established facts. Deadlines and legal consequences should be verified against the applicable law, service records, and the complete case context. Consult a qualified legal professional before taking action."
    },
    "legalNoticeAnalysisStatus": {
      "status": "completed",
      "analysisVersion": 1,
      "documentCategory": "LEGAL_NOTICE",
      "generationMode": "GEMINI",
      "model": "gemini-2.5-pro",
      "coveragePercentage": 100,
      "hasArtifact": true
    },
    "disclaimer": "NyayaAI provides document-based legal information and analysis, not a legal opinion. Statements in a legal notice are claims made by the sender and are not independently established facts. Deadlines and legal consequences should be verified against the applicable law, service records, and the complete case context. Consult a qualified legal professional before taking action."
  },
  "message": "Legal notice deep analysis completed successfully"
}
```

### 1.21 `GET /api/v1/documents/:documentId/legal-notice-analysis`
Retrieves the full persisted legal notice analysis artifact from private object storage (`.legal-notice-analysis.json`).
- **Response `200 OK`**: Returns full analysis payload.
- **Errors**: `404 Not Found` (`LEGAL_NOTICE_ANALYSIS_NOT_FOUND`) if legal notice analysis has not been performed yet.

### 1.22 `GET /api/v1/documents/:documentId/legal-notice-analysis/status`
Retrieves lightweight legal notice analysis status and coverage metrics from MongoDB document record.
- **Status Values**: Strictly one of `pending`, `processing`, `completed`, `partial`, `failed`.
- **Response `200 OK`**: Returns `{ documentId, legalNoticeAnalysisStatus }`.

### 1.23 `POST /api/v1/documents/:documentId/legal-notice-analysis/retry`
Re-runs legal notice analysis, safely resetting prior state and incrementing `analysisVersion`.
- **Response `200 OK`**: Returns refreshed legal notice analysis payload with incremented `analysisVersion`.

### 1.24 `POST /api/v1/documents/:documentId/analyze`
Generates structured legal intelligence based on document category.
- **Request Body**:
```json
{
  "analysisType": "fir_analysis" // or "legal_notice_analysis", "contract_analysis", "summary"
}
```
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "analysisId": "6735a123f1a2b3c4d5e6f712",
    "analysisType": "fir_analysis",
    "executiveSummary": "FIR registered at Indiranagar PS regarding alleged cheating under Section 318 BNS...",
    "firDetails": {
      "policeStation": "Indiranagar Police Station",
      "firNumber": "FIR No. 142/2024",
      "registrationDate": "2024-09-12",
      "complainant": "Rajesh Sharma",
      "allegedOffences": [
        { "section": "Section 318", "act": "Bharatiya Nyaya Sanhita, 2023", "description": "Cheating" }
      ]
    },
    "riskObservations": [ ... ],
    "questionsForCounsel": [ ... ],
    "provenanceReferences": [ ... ]
  }
}
```

### 1.7 `GET /api/v1/documents/:documentId/analysis`
Fetches the latest structured analysis run for the document.

### 1.8 `POST /api/v1/documents/:documentId/chat`
Conversational document Q&A grounded strictly in the document text.
- **Request Body**:
```json
{
  "message": "What is the notice period required for termination under this agreement?",
  "history": []
}
```
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "answer": "Under Clause 11.2 of the agreement (Page 6), either party may terminate by giving thirty (30) days prior written notice...",
    "citations": [
      { "pageNumber": 6, "paragraphNumber": 2, "excerpt": "Clause 11.2: Either party may terminate..." }
    ],
    "confidenceScore": 0.94,
    "disclaimer": "This analysis is for informational purposes only..."
  }
}
```

### 1.9 `POST /api/v1/documents/compare`
Compares two documents owned by the user.
- **Request Body**:
```json
{
  "baseDocumentId": "6735a123f1a2b3c4d5e6f707",
  "comparisonDocumentId": "6735a123f1a2b3c4d5e6f708"
}
```
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "summaryOfChanges": "The revised lease extends the lock-in period from 11 months to 24 months and increases monthly maintenance by 15%...",
    "commonClauses": [ ... ],
    "modifiedClauses": [
      {
        "clauseTopic": "Lock-in Period",
        "docA": { "page": 2, "text": "11 months minimum commitment" },
        "docB": { "page": 2, "text": "24 months minimum commitment" },
        "legalImpact": "Substantially increases lessee financial liability."
      }
    ],
    "addedClauses": [ ... ],
    "removedClauses": [ ... ]
  }
}
```

### 1.25 `POST /api/v1/documents/:documentId/contract-analysis`
Orchestrates Contract Deep Analysis across 8 core dimensions + 24 key provisions checklist + neutral review flags.
- **Request Body (Optional)**:
```json
{
  "options": {
    "priority": "normal"
  }
}
```
- **Preconditions**:
  1. Document extraction completed (`.extraction.json` present) — otherwise `400 DOCUMENT_NOT_EXTRACTED`.
  2. Scanned documents require completed OCR — otherwise `422 SCANNED_DOCUMENT_REQUIRES_OCR`.
  3. Incompatible document categories (FIRs, criminal complaints) rejected with `422 DOCUMENT_TYPE_NOT_SUPPORTED`.
  4. Concurrency guard blocks duplicate runs — `409 CONTRACT_ANALYSIS_ALREADY_IN_PROGRESS`.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f710",
    "contractAnalysis": {
      "status": "completed",
      "generationMode": "GEMINI",
      "modelUsed": "gemini-3.8-flash",
      "contractIdentification": {
        "title": "Commercial Lease Agreement",
        "contractType": "LEASE_AGREEMENT",
        "referenceNumber": "CLA/2024/DEL/042",
        "executionDate": "2024-10-01",
        "effectiveDate": "2024-11-01",
        "duration": "9 years",
        "renewalConditions": "Mutual consent with 15% escalation",
        "governingLanguage": "English"
      },
      "parties": [
        {
          "name": "CyberEdge Real Estate LLP",
          "role": "LESSOR",
          "address": "Sector 62, Noida"
        },
        {
          "name": "Quantico Analytics India Pvt Ltd",
          "role": "LESSEE",
          "address": "Connaught Place, New Delhi"
        }
      ],
      "financialAndPaymentTerms": [
        {
          "termType": "RENT",
          "amount": 500000,
          "formattedAmount": "₹5,00,000",
          "currency": "INR",
          "frequency": "MONTHLY",
          "is_established_debt": false
        }
      ],
      "importantProvisions": [
        {
          "provisionType": "CONFIDENTIALITY",
          "status": "EXPLICITLY_FOUND",
          "heading": "Clause 8. Confidentiality",
          "summary": "Parties agree to maintain strict confidentiality"
        }
      ],
      "reviewFlags": [
        {
          "flagType": "JURISDICTION_CONFLICT",
          "severity": "OBSERVATION",
          "observation": "Arbitration seat is New Delhi, while court jurisdiction is Gautam Buddha Nagar."
        }
      ],
      "coverage": {
        "totalPages": 4,
        "processedPages": 4,
        "coveragePercentage": 100.0
      },
      "disclaimer": "NyayaAI provides document-based legal information and analysis, not a legal opinion or advice..."
    },
    "contractAnalysisStatus": {
      "status": "completed",
      "analysisVersion": 1,
      "coveragePercentage": 100.0,
      "hasArtifact": true
    },
    "disclaimer": "NyayaAI provides document-based legal information and analysis, not a legal opinion or advice. Contractual terms, obligations, and review observations reflect statements found in the uploaded text and are not judicial determinations of enforceability, validity, or liability. Absence of a provision from the uploaded file does not establish that the executed agreement lacks that provision. Consult a qualified legal professional for legal advice, drafting, and contract execution."
  },
  "message": "Contract deep analysis completed successfully"
}
```

### 1.26 `GET /api/v1/documents/:documentId/contract-analysis`
Retrieves full persisted contract analysis artifact from private object storage (`.contract-analysis.json`).
- **Response `200 OK`**: Returns full analysis artifact.
- **Errors**: `404 Not Found` (`CONTRACT_ANALYSIS_NOT_FOUND`) if artifact is missing.

### 1.27 `GET /api/v1/documents/:documentId/contract-analysis/status`
Retrieves lightweight contract analysis status, version, and coverage metrics from MongoDB document record.
- **Status Values**: Strictly one of `pending`, `processing`, `completed`, `partial`, `failed`.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "documentId": "6735a123f1a2b3c4d5e6f710",
    "contractAnalysisStatus": {
      "status": "completed",
      "analysisVersion": 1,
      "generationMode": "GEMINI",
      "model": "gemini-3.8-flash",
      "coveragePercentage": 100.0,
      "processedPageCount": 4,
      "totalPageCount": 4,
      "hasArtifact": true
    }
  },
  "message": "Contract analysis status retrieved"
}
```

### 1.28 `POST /api/v1/documents/:documentId/contract-analysis/retry`
Retries failed or re-executes contract analysis, resetting status to `pending` and incrementing `analysisVersion`.

---

### 1.29 `POST /api/v1/documents/:documentId/index`
Indexes extracted document segments into Qdrant collection `case_document_chunks` (dim: 768, Cosine).
- **Authentication**: Required (`Bearer <JWT>`). Anti-IDOR enforced.
- **Preconditions**: Document must be extracted (`extraction.status === 'completed'`). Otherwise returns `400 DOCUMENT_NOT_EXTRACTED`.
- **Concurrency**: Guarded against concurrent indexing (`409 INDEXING_ALREADY_IN_PROGRESS`).
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "status": "completed",
    "indexedAt": "2026-11-15T18:00:00.000Z",
    "chunkCount": 8,
    "embeddingModel": "gemini-embedding-2",
    "embeddingDimension": 768,
    "collectionName": "case_document_chunks",
    "errorCode": null,
    "lastError": null
  },
  "message": "Document indexed successfully for chat"
}
```

### 1.30 `GET /api/v1/documents/:documentId/indexing-status`
Retrieves vector indexing status and chunk count for a document.
- **Response `200 OK`**: Returns `vectorIndexing` object.

### 1.31 `POST /api/v1/documents/chat/sessions`
Creates a new document chat session with selected document IDs.
- **Payload**:
  - `documentIds`: Array of MongoDB ObjectIds (min 1, required).
  - `title`: String (optional).
  - `caseId`: ObjectId (optional).
- **Anti-IDOR**: Verifies access/ownership for every document in `documentIds`.
- **Response `201 Created`**: Returns populated `DocumentChatSession`.

### 1.32 `GET /api/v1/documents/chat/sessions`
Lists active document chat sessions owned by the authenticated user, sorted by `lastMessageAt: -1`.
- **Query Params**: `caseId` (optional).
- **Response `200 OK`**: Returns array of sessions with populated document metadata.

### 1.33 `GET /api/v1/documents/chat/sessions/:sessionId`
Retrieves a specific document chat session. Enforces anti-IDOR ownership.

### 1.34 `DELETE /api/v1/documents/chat/sessions/:sessionId`
Deletes a chat session and cascades deletion of its associated messages.

### 1.35 `POST /api/v1/documents/chat/sessions/:sessionId/messages`
Submits a user question in the document chat session.
- **Payload**: `{ "content": "What is the monthly rent under Clause 3?" }` (1–2000 chars).
- **Orchestration**: Retrieves relevant chunks via Qdrant or deterministic lexical fallback, assembles prompt with `<UNTRUSTED_DOCUMENT_CONTENT>` boundaries, invokes Gemini (or deterministic synthesizer), verifies citations, saves user and assistant messages.
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "userMessage": {
      "_id": "6735a123f1a2b3c4d5e6f801",
      "role": "user",
      "content": "What is the monthly rent under Clause 3?"
    },
    "assistantMessage": {
      "_id": "6735a123f1a2b3c4d5e6f802",
      "role": "assistant",
      "content": "Based on the uploaded document, the monthly rent is Rs. 5,00,000/- on or before the 7th day of each calendar month [Document: Commercial_Lease.pdf, Page: 2, Clause 3.].",
      "citations": [
        {
          "documentId": "6735a123f1a2b3c4d5e6f710",
          "fileName": "Commercial_Lease.pdf",
          "pageNumber": 2,
          "clauseNumber": "Clause 3",
          "excerpt": "The Lessee shall pay monthly rent of Rs. 5,00,000/- on or before the 7th day of each calendar month.",
          "groundingScore": 0.95,
          "verificationStatus": "SUPPORTED"
        }
      ],
      "retrievalMetadata": {
        "retrievalMode": "SEMANTIC",
        "chunksRetrieved": 2,
        "topK": 5,
        "scoreThreshold": 0.35
      },
      "generationMode": "GEMINI",
      "groundingStatus": "SUPPORTED",
      "model": "gemini-3.8-flash"
    },
    "disclaimer": "NyayaAI provides document-based legal information, not legal advice. Responses are generated from selected uploaded documents and may require review by a qualified legal professional."
  }
}
```

### 1.36 `GET /api/v1/documents/chat/sessions/:sessionId/messages`
Retrieves chronologically ordered messages in a chat session.

---

### 1.37 `POST /api/v1/documents/comparisons`
Initiates a structured multi-document comparison across 2 to 5 selected legal documents.

- **Preconditions**:
  - Documents must belong to authenticated user (`ownerId`).
  - Minimum 2, maximum 5 documents required (`INSUFFICIENT_DOCUMENTS`, `MAX_DOCUMENTS_EXCEEDED`).
  - All documents must have completed text extraction (`DOCUMENT_NOT_EXTRACTED`).
  - Document categories must be compatible with selected `comparisonType` (`DOCUMENT_TYPE_NOT_SUPPORTED`).
- **Request Body**:
  ```json
  {
    "documentIds": ["6735a123f1a2b3c4d5e6f710", "6735a123f1a2b3c4d5e6f711"],
    "comparisonType": "CONTRACT_VERSIONS",
    "title": "Commercial Lease Agreement v1 vs Revised v2"
  }
  ```
- **Response `201 Created`**:
  ```json
  {
    "success": true,
    "data": {
      "_id": "6735a123f1a2b3c4d5e6f901",
      "ownerId": "6735a123f1a2b3c4d5e6f701",
      "documentIds": ["6735a123f1a2b3c4d5e6f710", "6735a123f1a2b3c4d5e6f711"],
      "comparisonType": "CONTRACT_VERSIONS",
      "title": "Commercial Lease Agreement v1 vs Revised v2",
      "status": "completed",
      "comparisonVersion": 1,
      "generationMode": "GEMINI",
      "model": "gemini-3.8-flash",
      "coverage": {
        "documentsCompared": 2,
        "totalDocumentsProvided": 2,
        "dimensionsAnalyzed": 8,
        "unsupportedDocumentsCount": 0
      },
      "documentsCompared": [
        {
          "documentId": "6735a123f1a2b3c4d5e6f710",
          "fileName": "Lease_Draft_v1.pdf",
          "documentType": "LEASE_AGREEMENT",
          "pages": 12
        },
        {
          "documentId": "6735a123f1a2b3c4d5e6f711",
          "fileName": "Lease_Draft_v2.pdf",
          "documentType": "LEASE_AGREEMENT",
          "pages": 14
        }
      ],
      "summary": "Version 2 increases monthly rent consideration from Rs. 4,50,000/- to Rs. 5,00,000/- and incorporates an institutional arbitration clause seated in New Delhi under the Arbitration and Conciliation Act, 1996.",
      "differences": [
        {
          "differenceId": "diff-001",
          "dimension": "financial_terms",
          "category": "MODIFIED",
          "title": "Monthly Rent Escalation",
          "description": "Monthly rent increased by Rs. 50,000 per calendar month.",
          "affectedDocumentIds": ["6735a123f1a2b3c4d5e6f710", "6735a123f1a2b3c4d5e6f711"],
          "evidence": [
            {
              "documentId": "6735a123f1a2b3c4d5e6f710",
              "fileName": "Lease_Draft_v1.pdf",
              "pageNumber": 2,
              "clauseNumber": "Clause 3.1",
              "verbatimExcerpt": "The Lessee shall pay monthly rent of Rs. 4,50,000/-",
              "validationStatus": "EXACT_MATCH"
            }
          ]
        }
      ],
      "parties": [...],
      "dates": [...],
      "financialTerms": [...],
      "clauses": [...],
      "legalReferences": [...],
      "missingInformation": [...],
      "similarities": [...],
      "disclaimer": "NyayaAI provides document-based comparison and legal information, not legal advice. Comparison findings reflect content located in the selected uploaded documents and do not determine legal validity, enforceability, liability, or judicial outcomes. Consult a qualified legal professional for legal decisions."
    }
  }
  ```

### 1.38 `GET /api/v1/documents/comparisons`
Lists comparisons owned by the authenticated user.
- **Query Params**: `page` (default: 1), `limit` (default: 20), `status` (optional).
- **Response `200 OK`**: `{ success: true, data: [...], pagination: { ... } }`

### 1.39 `GET /api/v1/documents/comparisons/:comparisonId`
Retrieves the full comparison record and merges the private storage artifact (`${storageKey}.comparison.json`).
- **Response `200 OK`**: Full comparison record with complete dimension arrays and citations.

### 1.40 `GET /api/v1/documents/comparisons/:comparisonId/status`
Lightweight tracking status endpoint.
- **Response `200 OK`**: `{ success: true, data: { status, comparisonVersion, generationMode, coverage, completedAt } }`

### 1.41 `POST /api/v1/documents/comparisons/:comparisonId/retry`
Retries comparison execution.
- **Guardrails**: Rejects with `409 Conflict` if currently in `processing` state. Increments `comparisonVersion`.
- **Response `200 OK`**: Newly synthesized comparison record and updated private storage artifact.

### 1.42 `DELETE /api/v1/documents/comparisons/:comparisonId`
Deletes comparison metadata and purges the private storage artifact `${storageKey}.comparison.json`.
- **Response `200 OK`**: `{ success: true, message: "Document comparison deleted successfully" }`

---

## 2. Internal Python AI Microservice API (`:8000`)

Protected by `X-AI-Service-Secret` header.

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/v1/internal/documents/extract` | `POST` | Multi-format text extraction (PDF, DOCX, TXT), scanned detection (JSON Base64) |
| `/api/v1/internal/documents/extract-raw` | `POST` | Binary streaming document text extraction with header metadata |
| `/api/v1/internal/documents/ocr-status` | `GET` | Reports Tesseract binary and pytesseract availability in Python environment |
| `/api/v1/internal/documents/classify` | `POST` | Document classification into controlled legal taxonomy |
| `/api/v1/internal/documents/analyze-structure` | `POST` | Multi-indicator classification & structured metadata extraction with field-level provenance |
| `/api/v1/internal/documents/summarize` | `POST` | AI-powered source-grounded summarization & map-reduce orchestrator |
| `/api/v1/internal/documents/fir-analysis` | `POST` | Deep structured FIR & police complaint analysis engine with source coordinates & presumption of innocence |
| `/api/v1/internal/documents/legal-notice-analysis` | `POST` | Deep structured Legal Notice & Notice Reply analysis engine with demand extraction, financial claim parsing, response deadlines, and notice reply comparison |
| `/api/v1/internal/documents/contract-analysis` | `POST` | Deep structured Contract & Agreement analysis across 8 core dimensions + 24 provisions checklist + neutral review flags |
| `/api/v1/internal/documents/index` | `POST` | Embeds segments with `gemini-embedding-2` (768d) and upserts idempotently to Qdrant collection `case_document_chunks` |
| `/api/v1/internal/documents/delete-index` | `POST` | Deletes vector points matching `document_id` and `owner_user_id` from Qdrant |
| `/api/v1/internal/documents/chat/generate` | `POST` | Executes isolated semantic/lexical retrieval, prompt defense assembly, Gemini invocation, and citation verification |
| `/api/v1/internal/documents/compare` | `POST` | Executes multi-document comparison across 8 core dimensions with sandboxed untrusted boundaries and evidence verification |

---

## 3. Phase 8 — Step 12: Final Polish & Hardening Specification

### 3.1 Security Hardening & Authorization Controls
- **Universal Authentication**: Every public document endpoint requires JWT authentication via `authMiddleware`.
- **Anti-IDOR Ownership Verification**: Verified server-side via `verifyDocAccess()` and `ownerId.equals(req.user._id)`. No client-supplied tenant filters are trusted.
- **Internal Service Isolation**: Internal Python endpoints (`:8000`) strictly mandate `X-AI-Service-Secret` header matching `settings.AI_SERVICE_SECRET`.
- **Path Traversal Prevention**: Storage paths are validated against `baseDir` in `resolveStoragePath()` (`storage.service.js`).
- **Input Validation & File Sanitization**: Enforced 25MB file size limit, magic byte validation (PDF `%PDF-`, DOCX OpenXML `PK\x03\x04`), executable binary rejection (PE, ELF, Mach-O, shell scripts), and null-byte rejection in text files.

### 3.2 Data Integrity & Lifecycle Normalization
- **Status Enum Uniformity**: All asynchronous and processing operations use normalized statuses: `pending`, `processing`, `completed`, `partial`, `failed`.
- **Concurrency Protection**: Duplicate in-flight processing requests are rejected with `409 Conflict`.
- **Cascade Cleanup**: Deleting a document:
  1. Purges the binary file from private storage.
  2. Purges all auxiliary artifacts (`.extraction.json`, `.intelligence.json`, `.summary.json`, `.fir-analysis.json`, `.legal-notice-analysis.json`, `.contract-analysis.json`).
  3. Purges vector points from Qdrant collection `case_document_chunks`.
  4. Unlinks associated evidence items.
  5. Unlinks the document from active chat sessions (`$pull: { documentIds: doc._id }`).
  6. Flags referencing document comparisons as `status: "partial"`.

### 3.3 Legal Safeguards & AI Output Reliability
- **Presumption of Innocence**: In FIR analysis, all allegations are explicitly flagged with `isProvenFact: false`.
- **Evidence Verification Categorization**: Supported by multi-tiered validation statuses (`EXACT_MATCH`, `PARTIAL_MATCH`, `INFERRED`, `NOT_FOUND`, `UNABLE_TO_DETERMINE`).
- **Generation Mode Transparency**: Responses distinguish `GEMINI` from `DETERMINISTIC_FALLBACK` with explicit `fallbackReason`.
- **Mandatory Legal Disclaimer**: Included on all summaries, analyses, comparisons, and chat responses.
