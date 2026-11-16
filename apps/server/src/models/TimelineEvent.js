import mongoose from 'mongoose';

const TIMELINE_EVENT_TYPES = [
  'Hearing',
  'Pleading Filed',
  'Order Passed',
  'Notice Issued',
  'Arbitral Award',
  'Limitation Deadline',
  'Incident',
  'Communication',
  'Other',
];

const TIMELINE_SOURCES = ['manual', 'ai_extracted', 'court_docket'];
const DATE_CERTAINTIES = ['exact', 'approximate', 'uncertain', 'range'];

const timelineEventSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    eventDate: {
      type: Date,
      required: [true, 'Event date is required'],
    },
    title: {
      type: String,
      required: [true, 'Event title is required'],
      maxlength: [150, 'Title cannot exceed 150 characters'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Event description is required'],
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      trim: true,
    },
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      enum: {
        values: TIMELINE_EVENT_TYPES,
        message: '{VALUE} is not a valid timeline event type',
      },
    },
    orderSummary: {
      type: String,
      maxlength: [500, 'Order summary cannot exceed 500 characters'],
      trim: true,
      default: null,
    },
    nextSteps: {
      type: String,
      maxlength: [500, 'Next steps cannot exceed 500 characters'],
      trim: true,
      default: null,
    },
    source: {
      type: String,
      enum: {
        values: TIMELINE_SOURCES,
        message: '{VALUE} is not a valid timeline event source',
      },
      default: 'manual',
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
      index: true,
    },
    pageNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    sourceExcerpt: {
      type: String,
      maxlength: [1000, 'Source excerpt cannot exceed 1000 characters'],
      trim: true,
      default: null,
    },
    confidence: {
      type: Number,
      min: [0.0, 'Confidence must be at least 0.0'],
      max: [1.0, 'Confidence cannot exceed 1.0'],
      default: 1.0,
    },
    isVerified: {
      type: Boolean,
      default: function () {
        return this.source !== 'ai_extracted';
      },
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    dateCertainty: {
      type: String,
      enum: {
        values: DATE_CERTAINTIES,
        message: '{VALUE} is not a valid date certainty',
      },
      default: 'exact',
    },
    dateRangeEnd: {
      type: Date,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    collection: 'timeline_events',
  }
);

// Pre-validate hook for verification defaults based on source
timelineEventSchema.pre('validate', function (next) {
  if (this.isVerified && this.verifiedBy && !this.verifiedAt) {
    this.verifiedAt = new Date();
  }

  this.updatedAt = new Date();
  next();
});

// Pre-save hook: ensure linked document belongs to the same case
timelineEventSchema.pre('save', async function (next) {
  try {
    if (this.documentId) {
      const Document = mongoose.model('Document');
      const doc = await Document.findById(this.documentId).select('caseId');
      if (doc && doc.caseId && !doc.caseId.equals(this.caseId)) {
        return next(new Error('Cross-case reference violation: documentId belongs to a different case'));
      }
    }
    next();
  } catch (err) {
    next(err);
  }
});

// Indexes defined in docs/database-schema.md and docs/phase-9-database-design.md
timelineEventSchema.index({ caseId: 1, eventDate: -1 });
timelineEventSchema.index({ caseId: 1, source: 1 });
timelineEventSchema.index({ caseId: 1, isVerified: 1 });

export { TIMELINE_EVENT_TYPES, TIMELINE_SOURCES, DATE_CERTAINTIES };
export const TimelineEvent = mongoose.model('TimelineEvent', timelineEventSchema);
export default TimelineEvent;
