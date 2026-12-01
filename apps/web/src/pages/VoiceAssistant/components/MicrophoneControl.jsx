import React from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
} from 'lucide-react';

function getStatusDisplay(isSessionActive, state, isMuted, errorMsg) {
  if (!isSessionActive && state === 'error') {
    return {
      text: errorMsg || 'Unable to access microphone.',
      dotClass: 'bg-rose-500',
      textClass: 'text-rose-600',
    };
  }
  if (!isSessionActive && state === 'connecting') {
    return {
      text: 'Connecting...',
      dotClass: 'bg-amber-400 animate-pulse',
      textClass: 'text-amber-700',
    };
  }
  if (!isSessionActive) {
    return {
      text: 'Tap to start conversation',
      dotClass: 'bg-slate-300',
      textClass: 'text-slate-500',
    };
  }
  if (isMuted || state === 'muted') {
    return {
      text: 'Microphone muted',
      dotClass: 'bg-rose-400',
      textClass: 'text-rose-600',
    };
  }
  if (state === 'error') {
    return {
      text: errorMsg || 'Something went wrong. Please try again.',
      dotClass: 'bg-rose-500',
      textClass: 'text-rose-600',
    };
  }
  if (state === 'speaking' || state === 'ai_speaking') {
    return {
      text: 'Nyaya AI is speaking...',
      dotClass: 'bg-[#C49A52] animate-pulse',
      textClass: 'text-[#9A7432]',
    };
  }
  if (state === 'generating' || state === 'ai_generating') {
    return {
      text: 'Nyaya AI is thinking...',
      dotClass: 'bg-[#315E91] animate-pulse',
      textClass: 'text-[#315E91]',
    };
  }
  if (state === 'transcribing' || state === 'processing') {
    return {
      text: 'Understanding your question...',
      dotClass: 'bg-amber-500 animate-pulse',
      textClass: 'text-amber-700',
    };
  }
  if (state === 'interrupted') {
    return {
      text: 'Listening to you...',
      dotClass: 'bg-emerald-500 animate-ping',
      textClass: 'text-emerald-700',
    };
  }
  return {
    text: 'Listening...',
    dotClass:
      state === 'recording' || state === 'user_speaking'
        ? 'bg-emerald-500 animate-ping'
        : 'bg-emerald-500 animate-pulse',
    textClass: 'text-emerald-700',
  };
}

export default function MicrophoneControl({
  isSessionActive = false,
  isMuted = false,
  isSpeaking = false,
  state = 'idle',
  errorMsg = null,
  onToggleSession,
  onToggleMute,
  onInterrupt,
  onManualRecord,
}) {
  const isThinking = state === 'generating' || state === 'ai_generating';
  const isUnderstanding = state === 'transcribing' || state === 'processing';
  const isCurrentlySpeaking = isSpeaking || state === 'speaking' || state === 'ai_speaking';
  const isHearingSpeech = state === 'recording' || state === 'user_speaking' || state === 'interrupted';
  const statusInfo = getStatusDisplay(isSessionActive, state, isMuted, errorMsg);

  const handlePrimaryClick = () => {
    if (!isSessionActive) {
      onToggleSession?.();
      return;
    }
    if (isCurrentlySpeaking || isThinking) {
      onInterrupt?.();
      return;
    }
    if (isMuted) {
      onToggleMute?.();
      return;
    }
    if (!isUnderstanding) {
      onManualRecord?.();
    }
  };

  const buttonLabel = !isSessionActive
    ? 'Tap to start conversation'
    : isCurrentlySpeaking || isThinking
      ? 'Tap to interrupt Nyaya AI'
      : isMuted
        ? 'Tap to unmute microphone'
        : 'Microphone listening';

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Minimal Status Indicator */}
      <div className="inline-flex items-center gap-2 text-sm font-medium">
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusInfo.dotClass}`} />
        <span className={statusInfo.textClass}>{statusInfo.text}</span>
      </div>

      {/* Prominent Bottom-Center Microphone Controls */}
      <div className="flex items-center justify-center gap-5">
        {isSessionActive && (
          <button
            type="button"
            onClick={onToggleMute}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              isMuted
                ? 'bg-rose-50 border-rose-200 text-rose-600'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
        )}

        {/* Primary Large Circular Microphone Button */}
        <div className="relative flex items-center justify-center">
          {isSessionActive && !isMuted && (isHearingSpeech || isCurrentlySpeaking || state === 'listening') && (
            <span
              className={`absolute w-24 h-24 rounded-full animate-ping opacity-20 ${
                isCurrentlySpeaking
                  ? 'bg-[#C49A52]'
                  : isHearingSpeech
                    ? 'bg-emerald-500'
                    : 'bg-[#315E91]'
              }`}
            />
          )}

          <button
            type="button"
            onClick={handlePrimaryClick}
            aria-label={buttonLabel}
            title={buttonLabel}
            className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer ${
              !isSessionActive
                ? 'bg-[#14243A] hover:bg-[#1E3654] text-white ring-4 ring-slate-100'
                : isCurrentlySpeaking
                  ? 'bg-[#C49A52] hover:bg-[#B38840] text-white ring-4 ring-amber-100'
                  : isThinking || isUnderstanding
                    ? 'bg-[#315E91] text-white ring-4 ring-blue-100'
                    : isMuted
                      ? 'bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-100'
                      : isHearingSpeech
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-4 ring-emerald-100 scale-105'
                        : 'bg-[#14243A] hover:bg-[#1E3654] text-white ring-4 ring-blue-100'
            }`}
          >
            {isThinking || isUnderstanding ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : isCurrentlySpeaking ? (
              <Volume2 className="w-8 h-8 animate-pulse" />
            ) : isMuted ? (
              <MicOff className="w-8 h-8" />
            ) : (
              <Mic className="w-8 h-8" />
            )}
          </button>
        </div>

        {/* Separate End Conversation Button */}
        {isSessionActive && (
          <button
            type="button"
            onClick={onToggleSession}
            title="End conversation"
            className="h-11 px-4 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Conversation</span>
          </button>
        )}
      </div>
    </div>
  );
}
