import mongoose from 'mongoose';
import { CORPUS_IDS, LICENSE_STATUSES, VALID_CORPUS_IDS } from '../constants/legalCorpus.js';

/**
 * LegalSource Mongoose Schema
 * Collection: legal_sources
 * Purpose: Canonical provenance record for all Acts, gazettes, rules, and court judgment registries.
 * Adheres strictly to docs/database-schema.md
 */

export const sourceTypes = [
  'Central Act',
  'State Act',
  'Constitutional Text',
  'Supreme Court Judgment',
  'High Court Judgment',
  'Law Commission Report',
  'Gazette Notification',
];

export const ingestionStatuses = ['pending', 'chunked', 'indexed', 'failed'];

const legalSourceSchema = new mongoose.Schema(
  {
    sourceTitle: {
      type: String,
      required: [true, 'Source title is required'],
      trim: true,
      maxlength: [255, 'Source title cannot exceed 255 characters'],
    },
    sourceType: {
      type: String,
      required: [true, 'Source type is required'],
      enum: {
        values: sourceTypes,
        message: '{VALUE} is not a valid legal source type',
      },
    },
    sourceUrl: {
      type: String,
      trim: true,
      default: null,
    },
    issuingAuthority: {
      type: String,
      required: [true, 'Issuing authority is required'],
      trim: true,
    },
    publicationDate: {
      type: Date,
      required: [true, 'Publication date is required'],
    },
    documentVersion: {
      type: String,
      required: [true, 'Document version is required'],
      default: '1.0',
      trim: true,
    },
    storageKey: {
      type: String,
      required: [true, 'Storage key is required'],
      trim: true,
    },
    ingestionStatus: {
      type: String,
      required: [true, 'Ingestion status is required'],
      enum: {
        values: ingestionStatuses,
        message: '{VALUE} is not a valid ingestion status',
      },
      default: 'pending',
    },
    totalChunks: {
      type: Number,
      default: 0,
      min: 0,
    },
    corpusId: {
      type: String,
      enum: VALID_CORPUS_IDS,
      default: CORPUS_IDS.ACADEMIC,
      index: true,
    },
    licenseId: {
      type: String,
      trim: true,
      default: null,
    },
    licenseStatus: {
      type: String,
      enum: LICENSE_STATUSES,
      default: 'REVIEW_REQUIRED',
      index: true,
    },
    commercialUseAllowed: {
      type: Boolean,
      default: false,
      index: true,
    },
    permissionEvidenceRef: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    collection: 'legal_sources',
    timestamps: true,
  }
);

// Indexes defined in docs/database-schema.md
legalSourceSchema.index({ sourceTitle: 1 });
legalSourceSchema.index({ sourceType: 1 });
legalSourceSchema.index({ ingestionStatus: 1 });

const LegalSource = mongoose.model('LegalSource', legalSourceSchema);

export default LegalSource;
