import mongoose from 'mongoose';

const CASE_TYPES = [
  'Civil',
  'Criminal',
  'Commercial Arbitration',
  'Writ Petition',
  'Consumer Dispute',
  'Family/Matrimonial',
  'Advisory',
];

const CASE_STATUSES = [
  'Active',
  'In Hearing',
  'Reserved for Orders',
  'Disposed',
  'Draft',
];

const CASE_INTELLIGENCE_STATUSES = [
  'not_generated',
  'pending',
  'processing',
  'completed',
  'partial',
  'failed',
];

const caseSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Case owner reference is required'],
      index: true,
    },
    caseRefNumber: {
      type: String,
      required: [true, 'Case reference number is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Case title is required'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
      trim: true,
    },
    court: {
      type: String,
      required: [true, 'Court or tribunal name is required'],
      trim: true,
    },
    caseType: {
      type: String,
      required: [true, 'Case type is required'],
      enum: {
        values: CASE_TYPES,
        message: '{VALUE} is not an authorized case type',
      },
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: CASE_STATUSES,
        message: '{VALUE} is not a valid case status',
      },
      default: 'Active',
    },
    clientName: {
      type: String,
      required: [true, 'Client name is required'],
      maxlength: [120, 'Client name cannot exceed 120 characters'],
      trim: true,
    },
    opposingParty: {
      type: String,
      required: [true, 'Opposing party name is required'],
      maxlength: [120, 'Opposing party cannot exceed 120 characters'],
      trim: true,
    },
    judgeName: {
      type: String,
      maxlength: [120, 'Judge name cannot exceed 120 characters'],
      trim: true,
      default: null,
    },
    nextHearingDate: {
      type: Date,
      default: null,
    },
    description: {
      type: String,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
      trim: true,
      default: null,
    },
    isArchived: {
      type: Boolean,
      required: true,
      default: false,
    },
    intelligenceStatus: {
      type: String,
      enum: {
        values: CASE_INTELLIGENCE_STATUSES,
        message: '{VALUE} is not a valid case intelligence status',
      },
      default: 'not_generated',
      index: true,
    },
    lastAnalyzedAt: {
      type: Date,
      default: null,
    },
    activeIntelligenceReportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CaseIntelligenceReport',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'cases',
  }
);

// Indexes defined in docs/database-schema.md
caseSchema.index({ ownerId: 1, isArchived: 1 });
caseSchema.index({ status: 1 });
caseSchema.index({ nextHearingDate: 1 });

export { CASE_TYPES, CASE_STATUSES, CASE_INTELLIGENCE_STATUSES };
export const Case = mongoose.model('Case', caseSchema);
export default Case;
