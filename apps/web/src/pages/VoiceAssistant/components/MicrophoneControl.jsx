import React from 'react';
import {
  Mic,
  MicOff,
  Square,
  Volume2,
  VolumeX,
  PhoneOff,
  Loader2,
} from 'lucide-react';

export default function MicrophoneControl({
  isSessionActive = false,
  isMuted = false,
  isSpeaking = false,
  canReplay = false,
  state = 'idle',
  onToggleSession,
  onToggleMute,
  onInterrupt,
  onReplay,
  onStopSpeaking,
  onManualRecord,
  isRecording = false,
}) {
  const isGenerating = state === 'generating' || state === 'ai_generating';
  const isCurrentlySpeaking = isSpeaking || state === 'speaking' || state === 'ai_speaking';
  const isCurrentlyRecording = isRecording || state === 'recording' || state === 'user_speaking';
  const isTranscribing = state === 'transcribing';
  const isProcessing = state === 'processing';
  const canInterrupt = isGenerating;

  // Primary action button handler
  const handlePrimaryClick = () => {
    if (!isSessionActive) {
      onToggleSession?.();
      return;
    }
    if (isCurrentlySpeaking) {
      onStopSpeaking?.();
      return;
    }
    if (isGenerating) {
      onInterrupt?.();
      return;
    }
    if (isTranscribing || isProcessing) {
      return; // In-flight, wait
    }
    // Toggle recording on/off
    onManualRecord?.();
  };

  // Button title and aria
  const getButtonTitle = () => {
    if (!isSessionActive) return 'Start voice conversation';
    if (isCurrentlySpeaking) return 'Stop AI speaking';
    if (isGenerating) return 'Interrupt AI generation';
    if (isTranscribing) return 'Transcribing audio via local Whisper...';
    if (isProcessing) return 'Processing speech...';
    if (isCurrentlyRecording) return 'Stop recording & get answer';
    return 'Tap to speak your question';
  };

  return (
    <div className="flex flex-col items-center justify-center space-y-4">
      {/* Central Interactive Mic Button */}
      <div className="relative flex items-center justify-center">
        {/* Pulsing ring when active */}
        {isSessionActive && (
          <div
            className={`absolute w-28 h-28 rounded-full animate-ping opacity-25 ${
              isCurrentlyRecording
                ? 'bg-emerald-500'
                : isCurrentlySpeaking
                ? 'bg-amber-500'
                : isTranscribing
                ? 'bg-purple-500'
                : 'bg-[#315E91]'
            }`}
          />
        )}

        <button
          type="button"
          onClick={handlePrimaryClick}
          disabled={isTranscribing || isProcessing}
          className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-all transform hover:scale-105 active:scale-95 cursor-pointer disabled:cursor-wait ${
            !isSessionActive
              ? 'bg-[#14243A] hover:bg-[#1E3654] text-white ring-4 ring-slate-100'
              : isCurrentlyRecording
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-4 ring-emerald-200 animate-pulse'
              : isCurrentlySpeaking
              ? 'bg-[#C49A52] hover:bg-[#D4AA62] text-white ring-4 ring-amber-200'
              : isTranscribing || isProcessing
              ? 'bg-purple-600 text-white ring-4 ring-purple-200'
              : isMuted
              ? 'bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-200'
              : 'bg-[#315E91] hover:bg-[#254B75] text-white ring-4 ring-blue-200'
          }`}
          title={getButtonTitle()}
        >
          {!isSessionActive ? (
            <Mic className="w-8 h-8" />
          ) : isTranscribing || isProcessing ? (
            <Loader2 className="w-8 h-8 animate-spin" />
          ) : isMuted ? (
            <MicOff className="w-8 h-8" />
          ) : isCurrentlyRecording ? (
            <Square className="w-8 h-8 fill-current text-white" />
          ) : isCurrentlySpeaking ? (
            <VolumeX className="w-8 h-8" />
          ) : (
            <Mic className="w-8 h-8" />
          )}
        </button>
      </div>

      {/* Primary Action Label under the big button */}
      {isSessionActive && (
        <span className="text-[11px] font-semibold text-slate-600">
          {isCurrentlyRecording
            ? '🔴 Recording... Tap to Stop'
            : isTranscribing
            ? '⏳ Transcribing locally...'
            : isProcessing || isGenerating
            ? '🤖 Generating legal answer...'
            : isCurrentlySpeaking
            ? '🔊 Speaking... Tap to Stop'
            : '🎙️ Tap to Record Question'}
        </span>
      )}

      {/* Auxiliary Controls */}
      {isSessionActive && (
        <div className="flex items-center gap-3 animate-in fade-in">
          {/* Mute Mic Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              isMuted
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isMuted ? <MicOff className="w-3.5 h-3.5 text-rose-600" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{isMuted ? 'Muted' : 'Mute Mic'}</span>
          </button>

          {/* Explicit Barge-in Interrupt Button */}
          {canInterrupt && (
            <button
              type="button"
              onClick={onInterrupt}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer animate-in zoom-in-95"
              title="Cancel AI response generation"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Interrupt AI</span>
            </button>
          )}

          {canReplay && !isCurrentlySpeaking && (
            <button
              type="button"
              onClick={onReplay}
              className="px-3.5 py-1.5 rounded-xl bg-[#14243A] hover:bg-[#1E3654] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              title="Replay the latest response"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Play Response</span>
            </button>
          )}

          {isCurrentlySpeaking && (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              title="Stop spoken response"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Stop Speaking</span>
            </button>
          )}

          {/* End Call Button */}
          <button
            type="button"
            onClick={onToggleSession}
            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>End Session</span>
          </button>
        </div>
      )}
    </div>
  );
}
