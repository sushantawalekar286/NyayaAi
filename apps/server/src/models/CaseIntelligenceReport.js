import mongoose from 'mongoose';

const CASE_INTELLIGENCE_REPORT_STATUSES = [
  'pending',
  'processing',
  'completed',
  'partial',
  'failed',
];

const CASE_INTELLIGENCE_GENERATION_MODES = [
  'nvidia_nemotron',
  'gemini',
  'deterministic_fallback',
  'hybrid',
];

const contradictionSummarySchema = new mongoose.Schema(
  {
    topic: {
      type: String,
      required: [true, 'Contradiction topic is required'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Contradiction description is required'],
      trim: true,
    },
    severity: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    involvedDocumentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document',
      },
    ],
  },
  { _id: true }
);

const missingInfoSummarySchema = new mongoose.Schema(
  {
    item: {
      type: String,
      required: [true, 'Missing information item is required'],
      trim: true,
    },
    significance: {
      type: String,
      required: [true, 'Significance explanation is required'],
      trim: true,
    },
    recommendedAction: {
      type: String,
      trim: true,
      default: null,
    },
  },
  { _id: true }
);

const summaryOverviewSchema = new mongoose.Schema(
  {
    background: {
      type: String,
      maxlength: [3000, 'Background summary cannot exceed 3000 characters'],
      trim: true,
      default: null,
    },
    caseTheory: {
      type: String,
      maxlength: [2000, 'Case theory cannot exceed 2000 characters'],
      trim: true,
      default: null,
    },
    keyStrengths: [{ type: String, maxlength: 500, trim: true }],
    keyVulnerabilities: [{ type: String, maxlength: 500, trim: true }],
    recommendedNextSteps: [{ type: String, maxlength: 500, trim: true }],
  },
  { _id: false }
);

const caseIntelligenceReportSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner reference is required'],
      index: true,
    },
    version: {
      type: Number,
      required: [true, 'Report version is required'],
      default: 1,
      min: [1, 'Version must be at least 1'],
    },
    status: {
      type: String,
      required: [true, 'Report status is required'],
      enum: {
        values: CASE_INTELLIGENCE_REPORT_STATUSES,
        message: '{VALUE} is not a valid report status',
      },
      default: 'pending',
      index: true,
    },
    generationMode: {
      type: String,
      required: [true, 'Generation mode is required'],
      enum: {
        values: CASE_INTELLIGENCE_GENERATION_MODES,
        message: '{VALUE} is not a valid generation mode',
      },
      default: 'gemini',
    },
    model: {
      type: String,
      trim: true,
      default: null,
    },
    storageKey: {
      type: String,
      required: [true, 'Object storage key is required for full report artifact'],
      trim: true,
    },
    sourceDocumentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document',
      },
    ],
    sourceDocumentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    coverage: {
      totalDocumentsAnalyzed: { type: Number, default: 0, min: 0 },
      timelineEventsCount: { type: Number, default: 0, min: 0 },
      partiesIdentifiedCount: { type: Number, default: 0, min: 0 },
      issuesIdentifiedCount: { type: Number, default: 0, min: 0 },
      contradictionsCount: { type: Number, default: 0, min: 0 },
      missingInformationCount: { type: Number, default: 0, min: 0 },
    },
    summary: summaryOverviewSchema,
    summaryOverview: summaryOverviewSchema,
    contradictionCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    missingInformationCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    contradictionsSummary: [contradictionSummarySchema],
    missingInformationSummary: [missingInfoSummarySchema],
    aiExecutionMetadata: {
      promptTokens: { type: Number, default: null },
      completionTokens: { type: Number, default: null },
      executionTimeMs: { type: Number, default: null },
      isFallback: { type: Boolean, default: false },
    },
    lastError: {
      code: { type: String, default: null },
      message: { type: String, default: null },
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'case_intelligence_reports',
  }
);

// Pre-validate hook for metrics, sync, and completion timestamp
caseIntelligenceReportSchema.pre('validate', function (next) {
  if (this.status === 'completed' && !this.completedAt) {
    this.completedAt = new Date();
  }

  if (Array.isArray(this.sourceDocumentIds) && (!this.sourceDocumentCount || this.sourceDocumentCount === 0)) {
    this.sourceDocumentCount = this.sourceDocumentIds.length;
  }

  if (Array.isArray(this.contradictionsSummary) && (!this.contradictionCount || this.contradictionCount === 0)) {
    this.contradictionCount = this.contradictionsSummary.length;
  }

  if (Array.isArray(this.missingInformationSummary) && (!this.missingInformationCount || this.missingInformationCount === 0)) {
    this.missingInformationCount = this.missingInformationSummary.length;
  }

  if (this.generationMode === 'deterministic_fallback') {
    if (!this.aiExecutionMetadata) {
      this.aiExecutionMetadata = {};
    }
    this.aiExecutionMetadata.isFallback = true;
  }

  // Synchronize summary and summaryOverview
  if (this.summary && !this.summaryOverview) {
    this.summaryOverview = this.summary;
  } else if (this.summaryOverview && !this.summary) {
    this.summary = this.summaryOverview;
  }

  next();
});

// Pre-save hook: ensure linked documents belong to the same case
caseIntelligenceReportSchema.pre('save', async function (next) {
  try {
    if (Array.isArray(this.sourceDocumentIds) && this.sourceDocumentIds.length > 0) {
      const Document = mongoose.model('Document');
      const docs = await Document.find({ _id: { $in: this.sourceDocumentIds } }).select('caseId');
      for (const doc of docs) {
        if (doc.caseId && !doc.caseId.equals(this.caseId)) {
          return next(new Error('Cross-case reference violation: source document belongs to a different case'));
        }
      }
    }
    next();
  } catch (err) {
    next(err);
  }
});

// Indexes
caseIntelligenceReportSchema.index({ caseId: 1, version: -1 });
caseIntelligenceReportSchema.index({ caseId: 1, status: 1 });
caseIntelligenceReportSchema.index({ ownerId: 1, createdAt: -1 });

export { CASE_INTELLIGENCE_REPORT_STATUSES, CASE_INTELLIGENCE_GENERATION_MODES };
export const CaseIntelligenceReport = mongoose.model('CaseIntelligenceReport', caseIntelligenceReportSchema);
export default CaseIntelligenceReport;
