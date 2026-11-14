import mongoose from 'mongoose';

const CASE_MEMBER_ROLES = ['lead_counsel', 'associate', 'paralegal', 'viewer'];
const CASE_MEMBER_STATUSES = ['Pending', 'Accepted', 'Declined', 'Revoked'];
const CASE_PERMISSIONS = [
  'view_documents',
  'view_research',
  'manage_documents',
  'edit_strategy',
  'manage_evidence',
  'invite_members',
];

const caseMemberSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    role: {
      type: String,
      required: true,
      enum: {
        values: CASE_MEMBER_ROLES,
        message: '{VALUE} is not an authorized case collaboration role',
      },
      default: 'associate',
    },
    permissions: {
      type: [String],
      required: true,
      default: ['view_documents', 'view_research'],
      validate: {
        validator: function (perms) {
          if (!Array.isArray(perms)) return false;
          return perms.every((p) => CASE_PERMISSIONS.includes(p));
        },
        message: 'One or more permissions are invalid for case collaboration',
      },
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Inviting user reference is required'],
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: CASE_MEMBER_STATUSES,
        message: '{VALUE} is not a valid case member status',
      },
      default: 'Accepted',
    },
  },
  {
    timestamps: true,
    collection: 'case_members',
  }
);

// Indexes defined in docs/database-schema.md
caseMemberSchema.index({ caseId: 1, userId: 1 }, { unique: true });
caseMemberSchema.index({ userId: 1, status: 1 });

export { CASE_MEMBER_ROLES, CASE_MEMBER_STATUSES, CASE_PERMISSIONS };
export const CaseMember = mongoose.model('CaseMember', caseMemberSchema);
export default CaseMember;
