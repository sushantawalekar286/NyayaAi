import mongoose from 'mongoose';

const COMPARISON_TYPES = [
  'CONTRACT',
  'LEGAL_NOTICE_REPLY',
  'FIR_COMPLAINT',
  'JUDGMENT',
  'GENERAL',
];

const COMPARISON_STATUSES = [
  'pending',
  'processing',
  'completed',
  'partial',
  'failed',
];

const documentComparisonSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Comparison owner reference is required'],
      index: true,
    },
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      default: null,
      index: true,
    },
    documentIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Document',
        },
      ],
      required: [true, 'At least two documents must be selected for comparison'],
      validate: {
        validator: function (v) {
          return Array.isArray(v) && v.length >= 2 && v.length <= 5;
        },
        message: 'A comparison requires between 2 and 5 legal documents.',
      },
    },
    comparisonType: {
      type: String,
      enum: {
        values: COMPARISON_TYPES,
        message: '{VALUE} is not an authorized comparison type',
      },
      default: 'GENERAL',
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Comparison title is required'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
      default: 'Document Comparison',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: COMPARISON_STATUSES,
        message: '{VALUE} is not a valid comparison status',
      },
      default: 'pending',
      index: true,
    },
    comparisonVersion: {
      type: Number,
      default: 1,
      min: 1,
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
    storageKey: {
      type: String,
      required: [true, 'Result storage key is required'],
      unique: true,
      trim: true,
    },
    coverage: {
      totalDocuments: { type: Number, default: 0 },
      totalPages: { type: Number, default: 0 },
      processedPages: { type: Number, default: 0 },
      coveragePercentage: { type: Number, default: 0 },
      hasArtifact: { type: Boolean, default: false },
    },
    errorCode: {
      type: String,
      default: null,
    },
    lastError: {
      type: String,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'document_comparisons',
  }
);

documentComparisonSchema.index({ ownerId: 1, createdAt: -1 });
documentComparisonSchema.index({ caseId: 1, createdAt: -1 });

export { COMPARISON_TYPES, COMPARISON_STATUSES };
export const DocumentComparison = mongoose.model(
  'DocumentComparison',
  documentComparisonSchema
);
export default DocumentComparison;
