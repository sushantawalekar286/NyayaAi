import mongoose from 'mongoose';

const CHAT_SESSION_STATUSES = ['active', 'archived'];

const documentChatSessionSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Session owner reference is required'],
      index: true,
    },
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      default: null,
      index: true,
    },
    documentIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Document',
        },
      ],
      required: [true, 'At least one document must be selected'],
      validate: {
        validator: function (v) {
          return Array.isArray(v) && v.length > 0;
        },
        message: 'A chat session must include at least one legal document.',
      },
    },
    title: {
      type: String,
      required: [true, 'Session title is required'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
      default: 'Document Chat Session',
      trim: true,
    },
    status: {
      type: String,
      enum: {
        values: CHAT_SESSION_STATUSES,
        message: '{VALUE} is not a valid session status',
      },
      default: 'active',
      index: true,
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'document_chat_sessions',
  }
);

documentChatSessionSchema.index({ ownerId: 1, lastMessageAt: -1 });
documentChatSessionSchema.index({ caseId: 1, lastMessageAt: -1 });

export { CHAT_SESSION_STATUSES };
export const DocumentChatSession = mongoose.model(
  'DocumentChatSession',
  documentChatSessionSchema
);
export default DocumentChatSession;
