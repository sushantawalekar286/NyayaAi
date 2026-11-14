import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: [true, 'Hashed refresh token is required'],
      index: true,
    },
    userAgent: {
      type: String,
      default: null,
    },
    ipAddress: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration date is required'],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'sessions',
  }
);

// MongoDB automatic TTL eviction index
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1, refreshTokenHash: 1 });

/**
 * Check if session is currently valid
 */
sessionSchema.methods.isValid = function () {
  const isExpired = new Date() > this.expiresAt;
  const isRevoked = Boolean(this.revokedAt);
  return !isExpired && !isRevoked;
};

export const Session = mongoose.model('Session', sessionSchema);
export default Session;
