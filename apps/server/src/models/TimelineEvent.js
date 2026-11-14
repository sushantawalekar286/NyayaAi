import mongoose from 'mongoose';

const TIMELINE_EVENT_TYPES = [
  'Hearing',
  'Pleading Filed',
  'Order Passed',
  'Notice Issued',
  'Arbitral Award',
  'Limitation Deadline',
];

const timelineEventSchema = new mongoose.Schema(
  {
    caseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Case',
      required: [true, 'Case reference is required'],
      index: true,
    },
    eventDate: {
      type: Date,
      required: [true, 'Event date is required'],
    },
    title: {
      type: String,
      required: [true, 'Event title is required'],
      maxlength: [150, 'Title cannot exceed 150 characters'],
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Event description is required'],
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      trim: true,
    },
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      enum: {
        values: TIMELINE_EVENT_TYPES,
        message: '{VALUE} is not a valid timeline event type',
      },
    },
    orderSummary: {
      type: String,
      maxlength: [500, 'Order summary cannot exceed 500 characters'],
      trim: true,
      default: null,
    },
    nextSteps: {
      type: String,
      maxlength: [500, 'Next steps cannot exceed 500 characters'],
      trim: true,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    timestamps: false,
    collection: 'timeline_events',
  }
);

// Indexes defined in docs/database-schema.md
timelineEventSchema.index({ caseId: 1, eventDate: -1 });

export { TIMELINE_EVENT_TYPES };
export const TimelineEvent = mongoose.model('TimelineEvent', timelineEventSchema);
export default TimelineEvent;
