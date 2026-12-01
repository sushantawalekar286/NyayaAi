import mongoose from 'mongoose';

const CASE_PARTY_ROLES = [
  'Petitioner',
  'Respondent',
  'Complainant',
  'Accused',
  'Informant',
  'Witness',
  'Advocate',
  'Investigating Officer',
  'Victim',
  'Co-Accused',
  'Applicant',
  'Intervenor',
  'Defendant',
  'Arbitrator',
  'Other',
];

const CASE_PARTY_ENTITY_TYPES = [
  'Individual',
  'Organization',
  'Private Corporation',
  'Government Authority',
  'Police / Law Enforcement',
  'Financial Institution',
  'Trust / Society',
  'Other',
  'Unknown',
];

const CASE_PARTY_SOURCES = ['user_entered', 'ai_extracted', 'manual'];

const allegationOrClaimSchema = new mongoose.Schema(
  {
    summary: {
      type: String,
      required: [true, 'Allegation or claim summary is required'],
      maxlength: [500, 'Summary cannot exceed 500 characters'],
      trim: true,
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
    isProvenFact: {
      type: Boolean,
      default: false,
      immutable: true, // Strict legal rule: allegations are not proven facts
    },
  },
  { _id: true }
);

const casePartySchema = new mongoose.Schema(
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
    name: {
      type: String,
      required: [true, 'Party name is required'],
      maxlength: [200, 'Party name cannot exceed 200 characters'],
      trim: true,
    },
    role: {
      type: String,
      required: [true, 'Party role is required'],
      enum: {
        values: CASE_PARTY_ROLES,
        message: '{VALUE} is not an authorized legal party role',
      },
      index: true,
    },
    entityType: {
      type: String,
      enum: {
        values: CASE_PARTY_ENTITY_TYPES,
        message: '{VALUE} is not an authorized entity type',
      },
      default: 'Individual',
    },
    description: {
      type: String,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      trim: true,
      default: null,
    },
    contactInfo: {
      phone: { type: String, trim: true, default: null },
      email: { type: String, trim: true, lowercase: true, default: null },
      address: { type: String, trim: true, default: null },
    },
    representedBy: {
      type: String,
      maxlength: [200, 'Representative counsel cannot exceed 200 characters'],
      trim: true,
      default: null,
    },
    associatedClaims: [allegationOrClaimSchema],
    allegationsOrClaims: [allegationOrClaimSchema],
    source: {
      type: String,
      enum: {
        values: CASE_PARTY_SOURCES,
        message: '{VALUE} is not a valid party source',
      },
      default: 'user_entered',
      required: true,
      index: true,
    },
    sourceDocumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
      index: true,
    },
    sourcePageNumber: {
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
        return this.source === 'user_entered' || this.source === 'manual';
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
    isProvenFact: {
      type: Boolean,
      default: false, // Presumption of innocence: a party's presence or allegations do not imply guilt
    },
    notes: {
      type: String,
      maxlength: [1000, 'Notes cannot exceed 1000 characters'],
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'case_parties',
  }
);

// Pre-validate hook for source verification defaults and claims synchronization
casePartySchema.pre('validate', function (next) {
  // Set verifiedAt if verifiedBy is assigned and verifiedAt is null
  if (this.isVerified && this.verifiedBy && !this.verifiedAt) {
    this.verifiedAt = new Date();
  }

  // Synchronize associatedClaims and allegationsOrClaims if one is provided
  if (Array.isArray(this.associatedClaims) && this.associatedClaims.length > 0 && (!this.allegationsOrClaims || this.allegationsOrClaims.length === 0)) {
    this.allegationsOrClaims = this.associatedClaims;
  } else if (Array.isArray(this.allegationsOrClaims) && this.allegationsOrClaims.length > 0 && (!this.associatedClaims || this.associatedClaims.length === 0)) {
    this.associatedClaims = this.allegationsOrClaims;
  }

  next();
});

// Pre-save hook: ensure linked documentId belongs to the same case
casePartySchema.pre('save', async function (next) {
  try {
    if (this.sourceDocumentId) {
      const Document = mongoose.model('Document');
      const doc = await Document.findById(this.sourceDocumentId).select('caseId');
      if (doc && doc.caseId && !doc.caseId.equals(this.caseId)) {
        return next(new Error('Cross-case reference violation: sourceDocumentId belongs to a different case'));
      }
    }

    const claims = this.associatedClaims || this.allegationsOrClaims || [];
    if (claims.length > 0) {
      const Document = mongoose.model('Document');
      for (const claim of claims) {
        if (claim.documentId) {
          const doc = await Document.findById(claim.documentId).select('caseId');
          if (doc && doc.caseId && !doc.caseId.equals(this.caseId)) {
            return next(new Error('Cross-case reference violation: claim document belongs to a different case'));
          }
        }
      }
    }

    next();
  } catch (err) {
    next(err);
  }
});

// Indexes
casePartySchema.index({ caseId: 1, role: 1 });
casePartySchema.index({ caseId: 1, name: 1 });
casePartySchema.index({ caseId: 1, source: 1 });
casePartySchema.index({ caseId: 1, isVerified: 1 });

export { CASE_PARTY_ROLES, CASE_PARTY_ENTITY_TYPES, CASE_PARTY_SOURCES };
export const CaseParty = mongoose.model('CaseParty', casePartySchema);
export default CaseParty;
