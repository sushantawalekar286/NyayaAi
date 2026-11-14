import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/\S+@\S+\.\S+/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
    },
    role: {
      type: String,
      required: true,
      enum: {
        values: ['Citizen', 'Law Student', 'Lawyer', 'Admin'],
        message: '{VALUE} is not an authorized user role',
      },
      default: 'Citizen',
    },
    enrollmentNumber: {
      type: String,
      trim: true,
      sparse: true,
    },
    barCouncil: {
      type: String,
      trim: true,
    },
    courtAffiliations: {
      type: [String],
      default: [],
    },
    institutionName: {
      type: String,
      trim: true,
    },
    phoneNumber: {
      type: String,
      trim: true,
    },
    preferredLanguage: {
      type: String,
      required: true,
      enum: ['en', 'hi', 'mr'],
      default: 'en',
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    isVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    resetPasswordTokenHash: {
      type: String,
      default: null,
    },
    resetPasswordExpires: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

// Indexes defined in database-schema.md
userSchema.index({ role: 1 });

/**
 * Compare plain password with stored bcrypt hash
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

/**
 * Static helper to hash passwords with salt rounds of 12
 */
userSchema.statics.hashPassword = async function (plaintextPassword) {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(plaintextPassword, salt);
};

/**
 * Return safe object removing password hashes and security tokens
 */
userSchema.methods.toSafeObject = function () {
  return {
    id: this._id.toString(),
    _id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    role: this.role,
    enrollmentNumber: this.enrollmentNumber || null,
    barCouncil: this.barCouncil || null,
    courtAffiliations: this.courtAffiliations || [],
    institutionName: this.institutionName || null,
    phoneNumber: this.phoneNumber || null,
    preferredLanguage: this.preferredLanguage,
    isActive: this.isActive,
    isVerified: this.isVerified,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model('User', userSchema);
export default User;
