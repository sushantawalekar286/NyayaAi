import mongoose from 'mongoose';
import { CORPUS_IDS, LICENSE_STATUSES, VALID_CORPUS_IDS } from '../constants/legalCorpus.js';

/**
 * IndicLegalQARecord Mongoose Schema
 * Collection: indic_legal_qa_records
 * Purpose: Reconciled secondary QA references from IndicLegalQA (10K & Revised, CC BY 4.0).
 */
const indicLegalQARecordSchema = new mongoose.Schema(
  {
    qaId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    sourceDataset: {
      type: String,
      required: true,
      default: 'indic_legal_qa',
    },
    licenseId: {
      type: String,
      required: true,
      default: 'CC BY 4.0',
    },
    datasetVariant: {
      type: String,
      enum: ['10K', '10K_Revised', 'both'],
      required: true,
    },
    overlapStatus: {
      type: String,
      enum: ['unique_10k', 'unique_revised', 'identical_both', 'revised_answer_differs'],
      required: true,
      index: true,
    },
    caseName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    judgmentDate: {
      type: String,
      trim: true,
      default: null,
    },
    referencePdf: {
      type: String,
      trim: true,
      default: null,
    },
    matchedDocumentId: {
      type: String,
      trim: true,
      default: null,
    },
    hasReliableSourceReference: {
      type: Boolean,
      default: true,
    },
    question: {
      type: String,
      required: true,
      trim: true,
    },
    answer: {
      type: String,
      required: true,
      trim: true,
    },
    original10kAnswer: {
      type: String,
      default: null,
    },
    revisedAnswer: {
      type: String,
      default: null,
    },
    verificationStatus: {
      type: String,
      default: 'SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY',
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
      default: 'REVIEW_REQUIRED',
      index: true,
    },
    commercialUseAllowed: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    collection: 'indic_legal_qa_records',
    timestamps: true,
  }
);

indicLegalQARecordSchema.index(
  { caseName: 'text', question: 'text', answer: 'text' },
  { name: 'IndicLegalQATextIndex' }
);

const IndicLegalQARecord = mongoose.model('IndicLegalQARecord', indicLegalQARecordSchema);

export default IndicLegalQARecord;
