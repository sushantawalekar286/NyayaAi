import mongoose from 'mongoose';

const MESSAGE_SENDERS = ['user', 'assistant', 'system'];
const FEEDBACK_OPTIONS = ['like', 'dislike', 'none'];

const relevantSectionSchema = new mongoose.Schema(
  {
    act: { type: String, required: true },
    section: { type: String, required: true },
    description: { type: String, default: '' },
  },
  { _id: false }
);

const citationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    court: { type: String, default: '' },
    citation: { type: String, default: '' },
    summary: { type: String, default: '' },
  },
  { _id: false }
);

const sourceUsedSchema = new mongoose.Schema(
  {
    chunkId: { type: String, default: '' },
    actName: { type: String, default: '' },
    actShortCode: { type: String, default: '' },
    sectionNumber: { type: String, default: '' },
    sectionHeading: { type: String, default: '' },
    sourceFile: { type: String, default: '' },
    pageNumber: { type: Number, default: null },
    relevanceScore: { type: Number, default: 0 },
    isVerified: { type: Boolean, default: true },
    retrievalType: { type: String, default: 'unknown' },
    isSemanticVector: { type: Boolean, default: false },
    semanticSearchStatus: { type: String, default: 'not_verified' },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      required: [true, 'Conversation reference is required'],
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    sender: {
      type: String,
      required: [true, 'Sender is required'],
      enum: {
        values: MESSAGE_SENDERS,
        message: '{VALUE} is not an authorized message sender',
      },
    },
    generationStatus: {
      type: String,
      enum: ['completed', 'streaming', 'stopped', 'failed'],
      default: 'completed',
      index: true,
    },
    content: {
      type: String,
      default: '',
      validate: {
        validator: function (v) {
          if (this.generationStatus === 'streaming') return true;
          return typeof v === 'string' && v.trim().length > 0;
        },
        message: 'Message content cannot be empty',
      },
    },
    keyPoints: {
      type: [String],
      default: [],
    },
    relevantSections: {
      type: [relevantSectionSchema],
      default: [],
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
    sourcesUsed: {
      type: [sourceUsedSchema],
      default: [],
    },
    disclaimer: {
      type: String,
      default: 'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
    },
    feedback: {
      type: String,
      enum: FEEDBACK_OPTIONS,
      default: 'none',
    },
    tokenUsage: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for chronological querying within a thread
messageSchema.index({ conversationId: 1, createdAt: 1 });

const Message = mongoose.model('Message', messageSchema, 'messages');

export default Message;
