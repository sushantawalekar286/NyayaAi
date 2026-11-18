import React from 'react';
import {
  Mic,
  MicOff,
  Square,
  Volume2,
  VolumeX,
  Radio,
  Sparkles,
  PhoneOff,
} from 'lucide-react';
import Button from '../../../components/common/Button';

export default function MicrophoneControl({
  isSessionActive = false,
  isMuted = false,
  state = 'idle', // 'idle', 'connecting', 'listening', 'user_speaking', 'processing', 'ai_generating', 'ai_speaking', 'interrupted'
  onToggleSession,
  onToggleMute,
  onInterrupt,
}) {
  const canInterrupt = state === 'ai_speaking' || state === 'ai_generating';

  return (
    <div className="flex flex-col items-center justify-center space-y-4">
      {/* Central Interactive Mic Button */}
      <div className="relative flex items-center justify-center">
        {/* Pulsing ring when active */}
        {isSessionActive && (
          <div
            className={`absolute w-28 h-28 rounded-full animate-ping opacity-25 ${
              state === 'user_speaking'
                ? 'bg-emerald-500'
                : state === 'ai_speaking'
                ? 'bg-amber-500'
                : 'bg-[#315E91]'
            }`}
          />
        )}

        <button
          type="button"
          onClick={onToggleSession}
          className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-all transform hover:scale-105 active:scale-95 cursor-pointer ${
            !isSessionActive
              ? 'bg-[#14243A] hover:bg-[#1E3654] text-white ring-4 ring-slate-100'
              : state === 'user_speaking'
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-4 ring-emerald-200'
              : state === 'ai_speaking'
              ? 'bg-[#C49A52] hover:bg-[#D4AA62] text-white ring-4 ring-amber-200'
              : isMuted
              ? 'bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-200'
              : 'bg-[#315E91] hover:bg-[#254B75] text-white ring-4 ring-blue-200'
          }`}
          title={isSessionActive ? 'End voice conversation' : 'Start voice conversation'}
        >
          {isSessionActive ? (
            isMuted ? (
              <MicOff className="w-8 h-8" />
            ) : (
              <Mic className="w-8 h-8 animate-pulse" />
            )
          ) : (
            <Mic className="w-8 h-8" />
          )}
        </button>
      </div>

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
              title="Interrupt AI Speech Immediately"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Interrupt AI</span>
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
