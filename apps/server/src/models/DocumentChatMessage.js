import mongoose from 'mongoose';

const MESSAGE_ROLES = ['user', 'assistant', 'system'];
const CITATION_STATUSES = [
  'SUPPORTED',
  'PARTIALLY_SUPPORTED',
  'NOT_FOUND',
  'UNABLE_TO_DETERMINE',
];
const GROUNDING_STATUSES = [
  'SUPPORTED',
  'PARTIALLY_SUPPORTED',
  'NOT_FOUND',
  'UNABLE_TO_DETERMINE',
  'NO_RELEVANT_PASSAGES_FOUND',
];

const documentCitationSchema = new mongoose.Schema(
  {
    documentId: { type: String, default: '' },
    fileName: { type: String, default: '' },
    pageNumber: { type: Number, default: 1 },
    clauseNumber: { type: String, default: null },
    excerpt: { type: String, default: '' },
    groundingScore: { type: Number, default: 0 },
    verificationStatus: {
      type: String,
      enum: CITATION_STATUSES,
      default: 'UNABLE_TO_DETERMINE',
    },
  },
  { _id: false }
);

const documentChatMessageSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DocumentChatSession',
      required: [true, 'Chat session reference is required'],
      index: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Message owner reference is required'],
      index: true,
    },
    role: {
      type: String,
      required: [true, 'Message role is required'],
      enum: {
        values: MESSAGE_ROLES,
        message: '{VALUE} is not a valid message role',
      },
    },
    content: {
      type: String,
      required: [true, 'Message content cannot be empty'],
      maxlength: [5000, 'Message content cannot exceed 5000 characters'],
      trim: true,
    },
    citations: {
      type: [documentCitationSchema],
      default: [],
    },
    retrievalMetadata: {
      retrievalMode: { type: String, default: null },
      chunksRetrieved: { type: Number, default: 0 },
      topK: { type: Number, default: 5 },
      scoreThreshold: { type: Number, default: 0.35 },
    },
    generationMode: {
      type: String,
      enum: ['NVIDIA_NEMOTRON', 'GEMINI', 'DETERMINISTIC_FALLBACK', null],
      default: null,
    },
    groundingStatus: {
      type: String,
      enum: GROUNDING_STATUSES,
      default: 'UNABLE_TO_DETERMINE',
    },
    model: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'document_chat_messages',
  }
);

documentChatMessageSchema.index({ sessionId: 1, createdAt: 1 });
documentChatMessageSchema.index({ ownerId: 1, createdAt: -1 });

export { MESSAGE_ROLES, CITATION_STATUSES, GROUNDING_STATUSES };
export const DocumentChatMessage = mongoose.model(
  'DocumentChatMessage',
  documentChatMessageSchema
);
export default DocumentChatMessage;
