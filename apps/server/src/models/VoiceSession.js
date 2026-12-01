import mongoose from 'mongoose';

const turnSchema = new mongoose.Schema(
  {
    turnId: { type: String, required: true },
    role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
    transcript: { type: String, required: true },
    sources: { type: Array, default: [] },
    latencyMs: { type: Number, default: null },
    audioDurationMs: { type: Number, default: null },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const voiceSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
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
    language: {
      type: String,
      enum: ['English', 'Hindi', 'Marathi', 'Bengali', 'Tamil', 'Telugu', 'Gujarati'],
      default: 'English',
    },
    status: {
      type: String,
      enum: ['active', 'completed', 'interrupted', 'error'],
      default: 'active',
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    durationSeconds: {
      type: Number,
      default: 0,
    },
    turns: {
      type: [turnSchema],
      default: [],
    },
    latencyMetrics: {
      timeToFirstAudioMs: { type: Number, default: null },
      llmFirstTokenMs: { type: Number, default: null },
      vadLatencyMs: { type: Number, default: null },
      interruptionLatencyMs: { type: Number, default: null },
    },
    metadata: {
      browserAudioConstraints: { type: Object, default: {} },
      noiseSuppressionEnabled: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
  }
);

voiceSessionSchema.index({ userId: 1, createdAt: -1 });
voiceSessionSchema.index({ caseId: 1 }, { sparse: true });

const VoiceSession = mongoose.model('VoiceSession', voiceSessionSchema, 'voice_sessions');

export default VoiceSession;