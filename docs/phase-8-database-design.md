# NyayaAI — Phase 8 Database Design Specification
## Document Models, Analysis Schemas & Vector Payloads

> **STATUS: LOCKED FOR PHASE 8 IMPLEMENTATION**  
> **DATABASE: MongoDB `nyaya_ai` | VECTOR DB: Qdrant `:6333`**  
> **GOVERNANCE: Strict Non-Destructive Migrations & Zero Binary Blobs**

---

## 1. MongoDB Collection #7: `documents` (Extended)

In accordance with ADR 003 and `docs/database-schema.md`, `documents` represents stored file metadata, object storage references, and extraction status.

### 1.1 Extended Mongoose Schema Definition

```javascript
const documentSchema = new mongoose.Schema(
  {
    // Case linkage is optional in Phase 8 (supports standalone citizen uploads)
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      default: null,
      index: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Document owner reference is required'],
      index: true,
    },
    fileName: {
      type: String,
      required: [true, 'File name is required'],
      maxlength: [255, 'File name cannot exceed 255 characters'],
      trim: true,
    },
    fileSizeBytes: {
      type: Number,
      required: [true, 'File size in bytes is required'],
      max: [26214400, 'File size cannot exceed 25MB (26,214,400 bytes)'],
    },
    mimeType: {
      type: String,
      required: [true, 'MIME type is required'],
      enum: {
        values: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/msword',
          'text/plain',
        ],
        message: '{VALUE} is not an authorized legal document format.',
      },
    },
    storageKey: {
      type: String,
      required: [true, 'Object storage key is required'],
      unique: true,
      trim: true,
    },
    sha256Hash: {
      type: String,
      required: [true, 'SHA-256 hash digest is required'],
      match: [/^[a-fA-F0-9]{64}$/, 'Invalid SHA-256 hash format'],
      trim: true,
    },
    documentCategory: {
      type: String,
      enum: [
        'FIR',
        'Police notice',
        'Legal notice',
        'Court order',
        'Court judgment',
        'Bail application',
        'Contract',
        'Agreement',
        'Affidavit',
        'Other legal document',
        'Uncategorized',
      ],
      default: 'Uncategorized',
      index: true,
    },
    pageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    paragraphCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    extractedTextLength: {
      type: Number,
      default: 0,
    },
    isScanned: {
      type: Boolean,
      default: false,
    },
    ocrStatus: {
      type: String,
      enum: ['NOT_REQUIRED', 'PENDING', 'COMPLETED', 'OCR_ENGINE_NOT_CONFIGURED', 'FAILED'],
      default: 'NOT_REQUIRED',
    },
    status: {
      type: String,
      required: true,
      enum: ['uploading', 'uploaded', 'processing', 'analyzed', 'failed'],
      default: 'uploading',
      index: true,
    },
    analysisStatus: {
      type: String,
      enum: ['pending', 'analyzing', 'completed', 'failed'],
      default: 'pending',
    },
    processingProgress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    errorMessage: {
      type: String,
      default: null,
      trim: true,
    },
  },
  {
    timestamps: true,
    collection: 'documents',
  }
);

// Indexes
documentSchema.index({ ownerId: 1, createdAt: -1 });
documentSchema.index({ caseId: 1, status: 1 });
documentSchema.index({ ownerId: 1, sha256Hash: 1 }); // Prevents duplicate uploads per user
```

---

## 2. MongoDB Collection #12: `analysis_runs` (Mongoose Model)

Captures structured intelligence outputs produced by the Python AI service for documents.

### 2.1 Schema Definition

```javascript
const provenanceSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, default: null },
    paragraphNumber: { type: Number, default: null },
    excerptText: { type: String, default: '' },
    claim: { type: String, default: '' },
  },
  { _id: false }
);

const riskObservationSchema = new mongoose.Schema(
  {
    severity: { type: String, enum: ['Critical', 'High', 'Medium', 'Low', 'Info'], default: 'Medium' },
    title: { type: String, required: true },
    description: { type: String, required: true },
    clauseReference: { type: String, default: '' },
    suggestedMitigation: { type: String, default: '' },
  },
  { _id: false }
);

const analysisRunSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: [true, 'Document reference is required'],
      index: true,
    },
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      default: null,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    analysisType: {
      type: String,
      enum: ['summary', 'fir_analysis', 'legal_notice_analysis', 'contract_analysis', 'full_analysis'],
      required: true,
      default: 'summary',
    },
    documentCategory: {
      type: String,
      required: true,
      default: 'Other legal document',
    },
    executiveSummary: {
      type: String,
      required: [true, 'Executive summary is required'],
    },
    parties: [
      {
        role: { type: String, default: '' },
        entityName: { type: String, default: '' },
        representative: { type: String, default: '' },
        contactDetails: { type: String, default: '' },
      },
    ],
    keyDates: [
      {
        event: { type: String, required: true },
        date: { type: String, default: '' },
        isLimitationDate: { type: Boolean, default: false },
        statutoryWindow: { type: String, default: '' },
      },
    ],
    statutoryProvisions: [{ type: String }],
    obligationsAndCovenants: [{ type: String }],
    deadlinesAndActionItems: [{ type: String }],
    riskObservations: [riskObservationSchema],
    missingInformation: [{ type: String }],
    questionsForCounsel: [{ type: String }],

    // Specialized FIR analysis payloads
    firDetails: {
      policeStation: { type: String, default: '' },
      firNumber: { type: String, default: '' },
      registrationDate: { type: String, default: '' },
      complainant: { type: String, default: '' },
      accused: [{ type: String }],
      incidentDateLocation: { type: String, default: '' },
      allegedOffences: [{ section: String, act: String, description: String }],
      witnessesAndEvidence: [{ type: String }],
      proceduralSafeguards: [{ type: String }],
    },

    // Specialized Legal Notice payloads
    legalNoticeDetails: {
      sender: { type: String, default: '' },
      recipient: { type: String, default: '' },
      noticeDate: { type: String, default: '' },
      subject: { type: String, default: '' },
      demands: [{ type: String }],
      deadlines: [{ type: String }],
      threatenedConsequences: [{ type: String }],
    },

    // Specialized Contract payloads
    contractDetails: {
      contractType: { type: String, default: '' },
      effectiveDate: { type: String, default: '' },
      termDuration: { type: String, default: '' },
      paymentTerms: { type: String, default: '' },
      terminationClauses: [{ type: String }],
      confidentialityScope: { type: String, default: '' },
      indemnityAndLiability: { type: String, default: '' },
      disputeResolutionJurisdiction: { type: String, default: '' },
      oneSidedClauses: [{ clause: String, explanation: String }],
    },

    provenanceReferences: [provenanceSchema],
    rawModelResponse: { type: mongoose.Schema.Types.Mixed, default: null },
    tokenUsage: { type: Number, default: 0 },
    modelUsed: { type: String, default: 'gemini-3.8-flash' },
    isLiveGenerated: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    collection: 'analysis_runs',
  }
);

// Indexes
analysisRunSchema.index({ documentId: 1, createdAt: -1 });
analysisRunSchema.index({ userId: 1, createdAt: -1 });
analysisRunSchema.index({ caseId: 1, createdAt: -1 });
```

---

## 3. Qdrant Vector Collection: `case_document_chunks`

### 3.1 Point Configuration
- **Collection Name**: `case_document_chunks`
- **Vector Dimensions**: `768` (Matryoshka Representation Learning)
- **Distance Metric**: `Cosine`
- **Model**: `gemini-embedding-2`

### 3.2 Payload Schema
```json
{
  "chunk_id": "doc_6735a123_p1_c2",
  "document_id": "6735a123f1a2b3c4d5e6f707",
  "owner_user_id": "6735a123f1a2b3c4d5e6f701",
  "case_id": "6735a123f1a2b3c4d5e6f705",
  "page_number": 1,
  "paragraph_number": 2,
  "chunk_text": "Clause 4.1: The Tenant shall pay the monthly rent of Rs. 45,000/- on or before the 5th day of each English calendar month...",
  "source_file": "Rental_Agreement_Indiranagar.pdf",
  "embedding_model": "gemini-embedding-2",
  "embedding_version": "v2",
  "embedding_dimension": 768
}
```

### 3.3 Payload Indexes
- `owner_user_id` (Keyword)
- `document_id` (Keyword)
- `case_id` (Keyword)
