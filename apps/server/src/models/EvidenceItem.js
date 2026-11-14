import mongoose from 'mongoose';

const EVIDENCE_TYPES = [
  'Contract',
  'Site Record',
  'Expert Report',
  'Electronic Record',
  'Government Circular',
  'Affidavit',
  'Witness Statement',
];

const ADMISSIBILITY_STATUSES = [
  'Admitted',
  'Contested',
  'Judicially Noticed',
  'Pending Verification',
  'Inadmissible',
];

const evidenceItemSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    exhibitNumber: {
      type: String,
      required: [true, 'Exhibit or annexure designation is required'],
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Exhibit title or description is required'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
      trim: true,
    },
    evidenceType: {
      type: String,
      required: [true, 'Evidence category is required'],
      enum: {
        values: EVIDENCE_TYPES,
        message: '{VALUE} is not a valid evidence type',
      },
    },
    admissibilityStatus: {
      type: String,
      required: true,
      enum: {
        values: ADMISSIBILITY_STATUSES,
        message: '{VALUE} is not a valid admissibility status under BSA 2023',
      },
      default: 'Pending Verification',
    },
    bsaCertificateRequired: {
      type: Boolean,
      required: true,
      default: false,
    },
    bsaCertificatePresent: {
      type: Boolean,
      required: true,
      default: false,
    },
    custodyLocation: {
      type: String,
      maxlength: [200, 'Custody location cannot exceed 200 characters'],
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'evidence_items',
  }
);

// Indexes defined in docs/database-schema.md
evidenceItemSchema.index({ caseId: 1, exhibitNumber: 1 });
evidenceItemSchema.index({ caseId: 1, admissibilityStatus: 1 });

export { EVIDENCE_TYPES, ADMISSIBILITY_STATUSES };
export const EvidenceItem = mongoose.model('EvidenceItem', evidenceItemSchema);
export default EvidenceItem;
