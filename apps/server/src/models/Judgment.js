import mongoose from 'mongoose';

/**
 * Judgment Mongoose Schema
 * Collection: judgments
 * Purpose: Canonical repository of reported judgments, judicial benches, citations, and ratio decidendi.
 * Adheres strictly to docs/database-schema.md
 */

const authoritativeParagraphSchema = new mongoose.Schema(
  {
    paraNumber: { type: Number, required: true },
    text: { type: String, required: true },
  },
  { _id: false }
);

const judgmentSchema = new mongoose.Schema(
  {
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LegalSource',
      required: [true, 'Source reference is required'],
      index: true,
    },
    caseName: {
      type: String,
      required: [true, 'Case name is required'],
      trim: true,
      maxlength: [255, 'Case name cannot exceed 255 characters'],
    },
    court: {
      type: String,
      required: [true, 'Court of record is required'],
      trim: true,
    },
    neutralCitation: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
    },
    officialCitation: {
      type: String,
      required: [true, 'Official citation is required'],
      trim: true,
    },
    judgmentDate: {
      type: Date,
      required: [true, 'Judgment date is required'],
    },
    benchMembers: {
      type: [String],
      required: [true, 'Bench members are required'],
      validate: [(val) => val && val.length > 0, 'At least one bench member is required'],
    },
    decisionOutcome: {
      type: String,
      required: [true, 'Decision outcome is required'],
      trim: true,
    },
    ratioDecidendi: {
      type: String,
      required: [true, 'Ratio decidendi is required'],
      trim: true,
    },
    statutoryProvisionsCited: {
      type: [String],
      default: [],
    },
    facts: {
      type: String,
      required: [true, 'Facts statement is required'],
    },
    issues: {
      type: [String],
      default: [],
    },
    courtReasoning: {
      type: String,
      required: [true, 'Court reasoning is required'],
    },
    authoritativeParagraphs: {
      type: [authoritativeParagraphSchema],
      default: [],
    },
  },
  {
    collection: 'judgments',
    timestamps: true,
  }
);

// Indexes defined in docs/database-schema.md
judgmentSchema.index({ neutralCitation: 1 }, { unique: true, sparse: true });
judgmentSchema.index({ officialCitation: 1 });
judgmentSchema.index({ court: 1, judgmentDate: -1 });
judgmentSchema.index({ caseName: 'text', ratioDecidendi: 'text' });

const Judgment = mongoose.model('Judgment', judgmentSchema);

export default Judgment;
