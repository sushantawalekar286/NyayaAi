import mongoose from 'mongoose';

/**
 * NyayaAI Case Precedent Mongoose Schema
 * Collection: case_precedents
 *
 * Persists case-linked judicial precedents, linking canonical reported judgments
 * to litigation case dossiers and specific framed legal issues.
 *
 * Rules:
 * 1. ownerId is derived strictly from the trusted Case document, never from client input.
 * 2. attachedBy is derived strictly from the authenticated session user.
 * 3. Canonical Judgment records are NEVER modified when attaching or tagging a precedent.
 * 4. Multiple issue associations for one judgment within a case ARE permitted (e.g., relied upon
 *    for one issue, distinguished for another). However, duplicate active attachments for the exact
 *    same judgment and issue pair within the same case are prevented.
 */

export const PRECEDENT_TREATMENTS = [
  'binding',
  'persuasive',
  'distinguishable',
  'overruled',
  'pending_verification',
  'relied_upon',
  'distinguished_by_opposing',
];

export const PRECEDENT_STATUSES = ['Active', 'Archived', 'Discarded'];

const casePrecedentSchema = new mongoose.Schema(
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
      required: [true, 'Case owner reference is required'],
      index: true,
    },
    judgmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Judgment',
      required: [true, 'Judgment reference is required'],
      index: true,
    },
    relatedIssueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CaseIssue',
      default: null,
      index: true,
    },
    relevanceRationale: {
      type: String,
      required: [true, 'Relevance rationale is required'],
      trim: true,
      minlength: [5, 'Relevance rationale must be at least 5 characters'],
    },
    precedentTreatment: {
      type: String,
      enum: {
        values: PRECEDENT_TREATMENTS,
        message: '{VALUE} is not a valid precedent treatment',
      },
      default: 'pending_verification',
    },
    keyParagraphNumbers: {
      type: [Number],
      default: [],
    },
    status: {
      type: String,
      enum: {
        values: PRECEDENT_STATUSES,
        message: '{VALUE} is not a valid precedent status',
      },
      default: 'Active',
      index: true,
    },
    attachedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Attaching user reference is required'],
    },
  },
  {
    collection: 'case_precedents',
    timestamps: true,
  }
);

// Compound indexes for optimal dossier queries
casePrecedentSchema.index({ caseId: 1, status: 1 });
casePrecedentSchema.index({ caseId: 1, judgmentId: 1, relatedIssueId: 1, status: 1 });
casePrecedentSchema.index({ caseId: 1, relatedIssueId: 1 });
casePrecedentSchema.index({ ownerId: 1, status: 1 });

const CasePrecedent = mongoose.model('CasePrecedent', casePrecedentSchema);

export default CasePrecedent;
