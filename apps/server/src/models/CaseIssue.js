import mongoose from 'mongoose';

const CASE_ISSUE_CATEGORIES = [
  'Substantive Law',
  'Evidentiary Admissibility',
  'Procedural Compliance',
  'Jurisdiction & Forum',
  'Limitation & Delay',
  'Constitutional Validity',
  'Damages & Compensation',
  'Interim Relief / Injunction',
  'Other',
];

const CASE_ISSUE_STATUSES = ['Framed', 'Contested', 'Conceded', 'Adjudicated', 'Dropped'];
const CASE_ISSUE_PRIORITIES = ['High', 'Medium', 'Low'];
const CASE_ISSUE_SOURCES = ['manual', 'ai_identified'];

const statutoryProvisionSchema = new mongoose.Schema(
  {
    statute: {
      type: String,
      required: [true, 'Statute name is required'],
      trim: true,
    },
    section: {
      type: String,
      required: [true, 'Section identifier is required'],
      trim: true,
    },
    title: {
      type: String,
      trim: true,
      default: null,
    },
    statutoryVersion: {
      type: String,
      enum: {
        values: ['MODERN_CODE', 'COLONIAL_CODE', 'SPECIAL_ACT', 'UNKNOWN'],
        message: '{VALUE} is not a valid statutory version code',
      },
      default: 'MODERN_CODE',
    },
    crossReference: {
      type: String,
      trim: true,
      default: null, // e.g. 'Corresponding Section 420 IPC'
    },
    applicabilityRationale: {
      type: String,
      maxlength: [500, 'Rationale cannot exceed 500 characters'],
      trim: true,
      default: null,
    },
  },
  { _id: true }
);

const supportingFactSchema = new mongoose.Schema(
  {
    fact: {
      type: String,
      required: [true, 'Supporting fact statement is required'],
      trim: true,
    },
    sourceType: {
      type: String,
      enum: ['pleading', 'document_record', 'witness_statement', 'court_order', 'ai_observation', 'user_entered'],
      required: true,
      default: 'pleading',
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    pageNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    excerpt: {
      type: String,
      maxlength: [500, 'Fact excerpt cannot exceed 500 characters'],
      trim: true,
      default: null,
    },
  },
  { _id: true }
);

const sourceReferenceSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
    },
    pageNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    excerpt: {
      type: String,
      maxlength: [1000, 'Excerpt cannot exceed 1000 characters'],
      trim: true,
      default: null,
    },
  },
  { _id: true }
);

const caseIssueSchema = new mongoose.Schema(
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
    title: {
      type: String,
      required: [true, 'Issue title is required'],
      maxlength: [250, 'Issue title cannot exceed 250 characters'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Issue description is required'],
      maxlength: [2000, 'Issue description cannot exceed 2000 characters'],
      trim: true,
    },
    issueCategory: {
      type: String,
      required: [true, 'Issue category is required'],
      enum: {
        values: CASE_ISSUE_CATEGORIES,
        message: '{VALUE} is not a valid legal issue category',
      },
      index: true,
    },
    status: {
      type: String,
      enum: {
        values: CASE_ISSUE_STATUSES,
        message: '{VALUE} is not a valid issue status',
      },
      default: 'Framed',
      index: true,
    },
    priority: {
      type: String,
      enum: {
        values: CASE_ISSUE_PRIORITIES,
        message: '{VALUE} is not a valid priority',
      },
      default: 'Medium',
      index: true,
    },
    supportingFacts: [supportingFactSchema],
    relatedPartyIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CaseParty',
      },
    ],
    relatedEvidenceIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'EvidenceItem',
      },
    ],
    relatedDocumentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document',
      },
    ],
    legalProvisions: [statutoryProvisionSchema],
    relatedStatutoryProvisions: [statutoryProvisionSchema],
    source: {
      type: String,
      enum: {
        values: CASE_ISSUE_SOURCES,
        message: '{VALUE} is not a valid issue source',
      },
      default: 'manual',
      required: true,
      index: true,
    },
    sourceReferences: [sourceReferenceSchema],
    uncertaintyNotes: {
      type: String,
      maxlength: [1000, 'Uncertainty notes cannot exceed 1000 characters'],
      trim: true,
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: function () {
        return this.source === 'manual';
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
  },
  {
    timestamps: true,
    collection: 'case_issues',
  }
);

// Pre-validate hook for verification defaults and statutory provisions synchronization
caseIssueSchema.pre('validate', function (next) {
  if (this.isVerified && this.verifiedBy && !this.verifiedAt) {
    this.verifiedAt = new Date();
  }

  // Synchronize legalProvisions and relatedStatutoryProvisions
  if (Array.isArray(this.legalProvisions) && this.legalProvisions.length > 0 && (!this.relatedStatutoryProvisions || this.relatedStatutoryProvisions.length === 0)) {
    this.relatedStatutoryProvisions = this.legalProvisions;
  } else if (Array.isArray(this.relatedStatutoryProvisions) && this.relatedStatutoryProvisions.length > 0 && (!this.legalProvisions || this.legalProvisions.length === 0)) {
    this.legalProvisions = this.relatedStatutoryProvisions;
  }

  next();
});

// Pre-save hook: reject cross-case references for parties, evidence, and documents
caseIssueSchema.pre('save', async function (next) {
  try {
    // 1. Verify relatedPartyIds
    if (Array.isArray(this.relatedPartyIds) && this.relatedPartyIds.length > 0) {
      const CaseParty = mongoose.model('CaseParty');
      const parties = await CaseParty.find({ _id: { $in: this.relatedPartyIds } }).select('caseId');
      for (const party of parties) {
        if (!party.caseId.equals(this.caseId)) {
          return next(new Error('Cross-case reference violation: relatedPartyId belongs to a different case'));
        }
      }
    }

    // 2. Verify relatedEvidenceIds
    if (Array.isArray(this.relatedEvidenceIds) && this.relatedEvidenceIds.length > 0) {
      const EvidenceItem = mongoose.model('EvidenceItem');
      const exhibits = await EvidenceItem.find({ _id: { $in: this.relatedEvidenceIds } }).select('caseId');
      for (const exhibit of exhibits) {
        if (!exhibit.caseId.equals(this.caseId)) {
          return next(new Error('Cross-case reference violation: relatedEvidenceId belongs to a different case'));
        }
      }
    }

    // 3. Verify relatedDocumentIds
    if (Array.isArray(this.relatedDocumentIds) && this.relatedDocumentIds.length > 0) {
      const Document = mongoose.model('Document');
      const docs = await Document.find({ _id: { $in: this.relatedDocumentIds } }).select('caseId');
      for (const doc of docs) {
        if (doc.caseId && !doc.caseId.equals(this.caseId)) {
          return next(new Error('Cross-case reference violation: relatedDocumentId belongs to a different case'));
        }
      }
    }

    next();
  } catch (err) {
    next(err);
  }
});

// Indexes
caseIssueSchema.index({ caseId: 1, issueCategory: 1 });
caseIssueSchema.index({ caseId: 1, status: 1 });
caseIssueSchema.index({ caseId: 1, priority: 1 });
caseIssueSchema.index({ caseId: 1, source: 1 });
caseIssueSchema.index({ caseId: 1, isVerified: 1 });

export { CASE_ISSUE_CATEGORIES, CASE_ISSUE_STATUSES, CASE_ISSUE_PRIORITIES, CASE_ISSUE_SOURCES };
export const CaseIssue = mongoose.model('CaseIssue', caseIssueSchema);
export default CaseIssue;
