import mongoose from 'mongoose';
import { CORPUS_IDS, LICENSE_STATUSES, VALID_CORPUS_IDS } from '../constants/legalCorpus.js';

/**
 * SupremeCourtDocument Mongoose Schema
 * Collection: sc_knowledge_documents
 * Purpose: Persistent document metadata, SHA-256 deduplication, extraction/chunk/embedding tracking.
 * Zero binary PDF blobs stored in MongoDB (references original dataset archive/path only).
 */
export const scIngestionStatuses = [
  'pending',
  'extracted',
  'chunked',
  'indexed',
  'failed',
  'skipped_empty',
  'skipped_corrupt',
  'ocr_required',
  'ocr_processing',
  'ocr_completed',
  'ocr_low_quality',
  'ocr_failed',
  'unsupported_language',
  'missing_pdf',
];

export const scOcrStatuses = [
  'digital_text_extracted',
  'ocr_required',
  'ocr_processing',
  'ocr_completed',
  'ocr_low_quality',
  'ocr_failed',
  'unsupported_language',
  'not_applicable',
];

const supremeCourtDocumentSchema = new mongoose.Schema(
  {
    internalDocumentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    sourceDataset: {
      type: String,
      required: true,
      default: 'kaggle_sc_judgments',
      index: true,
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
    },
    originalPdfPath: {
      type: String,
      required: true,
      trim: true,
    },
    pdfSha256: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    fileSizeBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    pageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    caseNumber: {
      type: String,
      trim: true,
      default: null,
    },
    diaryNumber: {
      type: String,
      trim: true,
      default: null,
    },
    petitioner: {
      type: String,
      trim: true,
      default: null,
    },
    respondent: {
      type: String,
      trim: true,
      default: null,
    },
    petitionerAdvocate: {
      type: String,
      trim: true,
      default: null,
    },
    respondentAdvocate: {
      type: String,
      trim: true,
      default: null,
    },
    caseName: {
      type: String,
      trim: true,
      default: null,
    },
    benchMembers: {
      type: [String],
      default: [],
    },
    judges: {
      type: [String],
      default: [],
    },
    judgmentDate: {
      type: String,
      trim: true,
      default: null,
    },
    judgmentDates: {
      type: [String],
      default: [],
    },
    neutralCitation: {
      type: String,
      trim: true,
      default: null,
    },
    officialCitation: {
      type: String,
      trim: true,
      default: null,
    },
    language: {
      type: String,
      trim: true,
      default: 'ENG',
    },
    detectedLanguage: {
      type: String,
      trim: true,
      default: 'ENG',
    },
    court: {
      type: String,
      trim: true,
      default: 'Supreme Court of India',
    },
    documentType: {
      type: String,
      trim: true,
      default: 'Supreme Court Judgment',
    },
    sourceUrl: {
      type: String,
      trim: true,
      default: null,
    },
    licenseId: {
      type: String,
      trim: true,
      default: 'CC BY-NC-SA 4.0',
    },
    corpusId: {
      type: String,
      enum: VALID_CORPUS_IDS,
      default: CORPUS_IDS.ACADEMIC,
      index: true,
    },
    licenseStatus: {
      type: String,
      enum: LICENSE_STATUSES,
      default: 'NON_COMMERCIAL_ONLY',
      index: true,
    },
    commercialUseAllowed: {
      type: Boolean,
      default: false,
      index: true,
    },
    redistributionAllowed: {
      type: Boolean,
      default: false,
    },
    attributionRequired: {
      type: Boolean,
      default: true,
    },
    attributionText: {
      type: String,
      trim: true,
      default: null,
    },
    shareAlikeRequired: {
      type: Boolean,
      default: true,
    },
    permissionEvidenceRef: {
      type: String,
      trim: true,
      default: null,
    },
    sourceMetadataRecords: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    orphanPdfWithoutCsvRow: {
      type: Boolean,
      default: false,
    },
    duplicateStatus: {
      type: String,
      enum: ['unique', 'identical_pdf_duplicate', 'same_diary_different_pdf'],
      default: 'unique',
      index: true,
    },
    duplicateOfDocumentId: {
      type: String,
      trim: true,
      default: null,
    },
    extractionStatus: {
      type: String,
      trim: true,
      default: 'pending',
    },
    extractionMethod: {
      type: String,
      trim: true,
      default: 'pypdf_digital',
    },
    ocrStatus: {
      type: String,
      enum: scOcrStatuses,
      default: 'digital_text_extracted',
      index: true,
    },
    ocrMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    ingestionStatus: {
      type: String,
      enum: scIngestionStatuses,
      default: 'pending',
      index: true,
    },
    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    indexedVectorCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    retryCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastError: {
      type: String,
      default: null,
    },
    lastProcessedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'sc_knowledge_documents',
    timestamps: true,
  }
);

supremeCourtDocumentSchema.index({ diaryNumber: 1 }, { sparse: true });
supremeCourtDocumentSchema.index({ caseNumber: 1 }, { sparse: true });
supremeCourtDocumentSchema.index({ language: 1, ingestionStatus: 1 });
supremeCourtDocumentSchema.index({ pdfSha256: 1, duplicateStatus: 1 });

const SupremeCourtDocument = mongoose.model('SupremeCourtDocument', supremeCourtDocumentSchema);

export default SupremeCourtDocument;
