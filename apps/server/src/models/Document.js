import mongoose from 'mongoose';

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
];

const DOCUMENT_CATEGORIES = [
  'FIR',
  'LEGAL_NOTICE',
  'CONTRACT',
  'AGREEMENT',
  'COURT_ORDER',
  'JUDGMENT',
  'AFFIDAVIT',
  'OTHER',
];

const DOCUMENT_STATUSES = ['uploading', 'uploaded', 'processing', 'analyzed', 'failed'];

const documentSchema = new mongoose.Schema(
  {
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
        values: ALLOWED_MIME_TYPES,
        message: '{VALUE} is not an authorized legal document format. Only PDF, Word (DOCX/DOC), and TXT are supported.',
      },
    },
    documentCategory: {
      type: String,
      enum: {
        values: DOCUMENT_CATEGORIES,
        message: '{VALUE} is not an authorized legal document category',
      },
      default: 'OTHER',
      index: true,
    },
    storageKey: {
      type: String,
      required: [true, 'Object storage key is required'],
      unique: true,
      trim: true,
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
      min: 0,
    },
    isScanned: {
      type: Boolean,
      default: false,
    },
    ocrStatus: {
      type: String,
      enum: ['NOT_REQUIRED', 'PENDING', 'COMPLETED', 'OCR_ENGINE_NOT_CONFIGURED', 'UNSUPPORTED_EXTRACTION_FORMAT', 'FAILED'],
      default: 'NOT_REQUIRED',
    },
    processingProgress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    sha256Hash: {
      type: String,
      required: [true, 'SHA-256 hash digest is required'],
      match: [/^[a-fA-F0-9]{64}$/, 'Invalid SHA-256 hash format (must be 64 hexadecimal characters)'],
      trim: true,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: DOCUMENT_STATUSES,
        message: '{VALUE} is not a valid document processing status',
      },
      default: 'uploaded',
      index: true,
    },
    errorMessage: {
      type: String,
      default: null,
      trim: true,
    },
    documentIntelligence: {
      status: {
        type: String,
        enum: ['PENDING', 'COMPLETED', 'FAILED'],
        default: null,
      },
      documentType: {
        type: String,
        default: null,
      },
      documentCategory: {
        type: String,
        default: null,
      },
      subcategory: {
        type: String,
        default: null,
      },
      confidence: {
        type: Number,
        default: null,
        min: 0,
        max: 1,
      },
      classificationStatus: {
        type: String,
        enum: ['CLASSIFIED', 'NEEDS_REVIEW', 'UNKNOWN', null],
        default: null,
      },
      classifiedAt: {
        type: Date,
        default: null,
      },
      hasMetadata: {
        type: Boolean,
        default: false,
      },
      hasLegalReferences: {
        type: Boolean,
        default: false,
      },
    },
    documentSummary: {
      status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
        default: 'pending',
        index: true,
      },
      summaryVersion: {
        type: Number,
        default: 1,
      },
      generationMode: {
        type: String,
        enum: ['NVIDIA_NEMOTRON', 'GEMINI', 'DETERMINISTIC_FALLBACK', null],
        default: null,
      },
      model: {
        type: String,
        default: null,
      },
      fallbackReason: {
        type: String,
        default: null,
      },
      isLiveGenerated: {
        type: Boolean,
        default: false,
      },
      geminiSuccess: {
        type: Boolean,
        default: false,
      },
      generatedAt: {
        type: Date,
        default: null,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      processedPageCount: {
        type: Number,
        default: 0,
      },
      totalPageCount: {
        type: Number,
        default: 0,
      },
      processedSegmentCount: {
        type: Number,
        default: 0,
      },
      totalSegmentCount: {
        type: Number,
        default: 0,
      },
      coveragePercentage: {
        type: Number,
        default: 0,
      },
      errorCode: {
        type: String,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
      },
      hasArtifact: {
        type: Boolean,
        default: false,
      },
    },
    firAnalysis: {
      status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
        default: 'pending',
        index: true,
      },
      analysisVersion: {
        type: Number,
        default: 1,
      },
      generationMode: {
        type: String,
        enum: ['NVIDIA_NEMOTRON', 'GEMINI', 'DETERMINISTIC_FALLBACK', null],
        default: null,
      },
      model: {
        type: String,
        default: null,
      },
      fallbackReason: {
        type: String,
        default: null,
      },
      isLiveGenerated: {
        type: Boolean,
        default: false,
      },
      geminiSuccess: {
        type: Boolean,
        default: false,
      },
      generatedAt: {
        type: Date,
        default: null,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      processedPageCount: {
        type: Number,
        default: 0,
      },
      totalPageCount: {
        type: Number,
        default: 0,
      },
      processedSegmentCount: {
        type: Number,
        default: 0,
      },
      totalSegmentCount: {
        type: Number,
        default: 0,
      },
      coveragePercentage: {
        type: Number,
        default: 0,
      },
      errorCode: {
        type: String,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
      },
      hasArtifact: {
        type: Boolean,
        default: false,
      },
    },
    legalNoticeAnalysis: {
      status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
        default: 'pending',
        index: true,
      },
      analysisVersion: {
        type: Number,
        default: 1,
      },
      documentCategory: {
        type: String,
        default: null,
      },
      generationMode: {
        type: String,
        enum: ['NVIDIA_NEMOTRON', 'GEMINI', 'DETERMINISTIC_FALLBACK', null],
        default: null,
      },
      model: {
        type: String,
        default: null,
      },
      fallbackReason: {
        type: String,
        default: null,
      },
      isLiveGenerated: {
        type: Boolean,
        default: false,
      },
      geminiSuccess: {
        type: Boolean,
        default: false,
      },
      generatedAt: {
        type: Date,
        default: null,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      processedPageCount: {
        type: Number,
        default: 0,
      },
      totalPageCount: {
        type: Number,
        default: 0,
      },
      processedSegmentCount: {
        type: Number,
        default: 0,
      },
      totalSegmentCount: {
        type: Number,
        default: 0,
      },
      coveragePercentage: {
        type: Number,
        default: 0,
      },
      errorCode: {
        type: String,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
      },
      hasArtifact: {
        type: Boolean,
        default: false,
      },
    },
    contractAnalysis: {
      status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
        default: 'pending',
        index: true,
      },
      analysisVersion: {
        type: Number,
        default: 1,
      },
      documentCategory: {
        type: String,
        default: null,
      },
      generationMode: {
        type: String,
        enum: ['NVIDIA_NEMOTRON', 'GEMINI', 'DETERMINISTIC_FALLBACK', null],
        default: null,
      },
      model: {
        type: String,
        default: null,
      },
      fallbackReason: {
        type: String,
        default: null,
      },
      isLiveGenerated: {
        type: Boolean,
        default: false,
      },
      geminiSuccess: {
        type: Boolean,
        default: false,
      },
      generatedAt: {
        type: Date,
        default: null,
      },
      completedAt: {
        type: Date,
        default: null,
      },
      processedPageCount: {
        type: Number,
        default: 0,
      },
      totalPageCount: {
        type: Number,
        default: 0,
      },
      processedSegmentCount: {
        type: Number,
        default: 0,
      },
      totalSegmentCount: {
        type: Number,
        default: 0,
      },
      coveragePercentage: {
        type: Number,
        default: 0,
      },
      errorCode: {
        type: String,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
      },
      hasArtifact: {
        type: Boolean,
        default: false,
      },
    },
    vectorIndexing: {
      status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
        default: 'pending',
      },
      indexedAt: {
        type: Date,
        default: null,
      },
      chunkCount: {
        type: Number,
        default: 0,
      },
      embeddingModel: {
        type: String,
        default: 'nvidia/nemotron-3.5-embed-1b',
      },
      embeddingDimension: {
        type: Number,
        default: 768,
      },
      collectionName: {
        type: String,
        default: 'case_document_chunks',
      },
      errorCode: {
        type: String,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
      },
    },
  },
  {
    timestamps: true,
    collection: 'documents',
  }
);

// Indexes defined in docs/database-schema.md
documentSchema.index({ caseId: 1, status: 1 });
documentSchema.index({ ownerId: 1, createdAt: -1 });
documentSchema.index({ ownerId: 1, sha256Hash: 1 }, { unique: true });

export { ALLOWED_MIME_TYPES, DOCUMENT_CATEGORIES, DOCUMENT_STATUSES };
export const Document = mongoose.model('Document', documentSchema);
export default Document;
