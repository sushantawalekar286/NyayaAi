import mongoose from 'mongoose';

const CONVERSATION_CATEGORIES = [
  'General',
  'Criminal BNS',
  'Constitutional',
  'Commercial',
  'Civil Procedure',
  'Drafting',
];

const conversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      index: true,
    },
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      default: null,
    },
    title: {
      type: String,
      required: [true, 'Conversation title is required'],
      maxlength: [150, 'Conversation title cannot exceed 150 characters'],
      default: 'New Legal Inquiry',
      trim: true,
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: CONVERSATION_CATEGORIES,
        message: '{VALUE} is not a valid conversation category',
      },
      default: 'General',
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
      index: true,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for chronological querying by user
conversationSchema.index({ userId: 1, lastMessageAt: -1 });
conversationSchema.index({ caseId: 1 }, { sparse: true });

const Conversation = mongoose.model('Conversation', conversationSchema, 'conversations');

export default Conversation;
