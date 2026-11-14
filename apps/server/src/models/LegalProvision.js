import mongoose from 'mongoose';

/**
 * LegalProvision Mongoose Schema
 * Collection: legal_provisions
 * Purpose: Granular section-level statutory database supporting temporal validity, amendments, and cross-statute mappings.
 * Adheres strictly to docs/database-schema.md
 */

const amendmentHistorySchema = new mongoose.Schema(
  {
    amendmentAct: { type: String, trim: true },
    year: { type: Number },
    description: { type: String, trim: true },
  },
  { _id: false }
);

const crossMappedProvisionSchema = new mongoose.Schema(
  {
    actName: { type: String, trim: true },
    sectionNumber: { type: String, trim: true },
  },
  { _id: false }
);

const legalProvisionSchema = new mongoose.Schema(
  {
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LegalSource',
      required: [true, 'Source reference is required'],
      index: true,
    },
    actName: {
      type: String,
      required: [true, 'Act name is required'],
      trim: true,
    },
    actShortCode: {
      type: String,
      required: [true, 'Act short code is required'],
      trim: true,
      uppercase: true,
    },
    sectionNumber: {
      type: String,
      required: [true, 'Section number is required'],
      trim: true,
    },
    provisionTitle: {
      type: String,
      required: [true, 'Provision title is required'],
      trim: true,
    },
    provisionText: {
      type: String,
      required: [true, 'Provision text is required'],
    },
    punishmentDetails: {
      type: String,
      trim: true,
      default: null,
    },
    effectiveFrom: {
      type: Date,
      required: [true, 'Effective from date is required'],
    },
    effectiveTo: {
      type: Date,
      default: null,
    },
    isCurrent: {
      type: Boolean,
      required: [true, 'Current status is required'],
      default: true,
    },
    amendmentHistory: {
      type: [amendmentHistorySchema],
      default: [],
    },
    crossMappedProvision: {
      type: crossMappedProvisionSchema,
      default: null,
    },
  },
  {
    collection: 'legal_provisions',
    timestamps: true,
  }
);

// Indexes defined in docs/database-schema.md
legalProvisionSchema.index({ actShortCode: 1, sectionNumber: 1 }, { unique: true });
legalProvisionSchema.index({ isCurrent: 1 });
legalProvisionSchema.index({ effectiveFrom: 1, effectiveTo: 1 });

const LegalProvision = mongoose.model('LegalProvision', legalProvisionSchema);

export default LegalProvision;
