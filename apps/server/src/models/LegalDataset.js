import mongoose from 'mongoose';
import { CORPUS_IDS, LICENSE_STATUSES, VALID_CORPUS_IDS } from '../constants/legalCorpus.js';

/**
 * LegalDataset Mongoose Schema
 * Collection: legal_datasets
 * Purpose: Dataset-level provenance, licensing safeguards, discovery metrics, and pause/resume progress.
 */
const legalDatasetSchema = new mongoose.Schema(
  {
    datasetId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      enum: ['kaggle_sc_judgments', 'indic_legal_qa'],
    },
    datasetName: {
      type: String,
      required: true,
      trim: true,
    },
    sourceUrl: {
      type: String,
      required: true,
      trim: true,
    },
    licenseId: {
      type: String,
      required: true,
      trim: true,
    },
    attribution: {
      type: String,
      required: true,
      trim: true,
    },
    commercialUseAllowed: {
      type: Boolean,
      required: true,
      default: false,
    },
    redistributionAllowed: {
      type: Boolean,
      required: true,
      default: false,
    },
    deploymentApproved: {
      type: Boolean,
      required: true,
      default: false,
    },
    approvedBy: {
      type: String,
      trim: true,
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    approvalNotes: {
      type: String,
      trim: true,
      default: null,
    },
    corpusId: {
      type: String,
      enum: VALID_CORPUS_IDS,
      default: CORPUS_IDS.ACADEMIC,
      index: true,
    },
    eligibleCorpora: {
      type: [String],
      default: [CORPUS_IDS.ACADEMIC],
    },
    licenseStatus: {
      type: String,
      enum: LICENSE_STATUSES,
      default: 'REVIEW_REQUIRED',
      index: true,
    },
    attributionRequired: {
      type: Boolean,
      default: true,
    },
    shareAlikeRequired: {
      type: Boolean,
      default: false,
    },
    permissionEvidenceRef: {
      type: String,
      trim: true,
      default: null,
    },
    lastReviewedAt: {
      type: Date,
      default: null,
    },
    lastReviewedBy: {
      type: String,
      trim: true,
      default: null,
    },
    auditHistory: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    storagePath: {
      type: String,
      trim: true,
      default: null,
    },
    totalDiscoveredRecords: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalProcessedRecords: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalIndexedRecords: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalFailedRecords: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalChunks: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalVectors: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastDiscoveredAt: {
      type: Date,
      default: null,
    },
    lastIngestionAt: {
      type: Date,
      default: null,
    },
    discoverySnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    collection: 'legal_datasets',
    timestamps: true,
  }
);

legalDatasetSchema.index({ licenseId: 1, deploymentApproved: 1 });

const LegalDataset = mongoose.model('LegalDataset', legalDatasetSchema);

export default LegalDataset;
