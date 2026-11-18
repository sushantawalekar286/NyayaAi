import React, { useState, useEffect } from 'react';
import {
  Radio,
  Clock,
  Zap,
  ShieldAlert,
  Sparkles,
  Scale,
  Wifi,
  WifiOff,
} from 'lucide-react';
import AudioVisualizer from './AudioVisualizer';
import MicrophoneControl from './MicrophoneControl';
import Badge from '../../../components/common/Badge';

const STATE_CONFIG = {
  idle: { label: 'Ready to Converse', badge: 'secondary', ring: 'border-slate-200' },
  connecting: { label: 'Establishing WebRTC Transport...', badge: 'warning', ring: 'border-amber-300 animate-pulse' },
  listening: { label: 'Listening for Speech...', badge: 'primary', ring: 'border-blue-400' },
  user_speaking: { label: 'User Speaking', badge: 'success', ring: 'border-emerald-500 ring-2 ring-emerald-200' },
  processing: { label: 'Evaluating Legal Authorities...', badge: 'warning', ring: 'border-amber-400 animate-pulse' },
  ai_generating: { label: 'Synthesizing Response...', badge: 'info', ring: 'border-sky-400 animate-pulse' },
  ai_speaking: { label: 'AI Spoken Response Streaming', badge: 'gold', ring: 'border-[#C49A52] ring-2 ring-amber-200' },
  interrupted: { label: 'Interrupted by User Barge-In', badge: 'danger', ring: 'border-rose-400 ring-2 ring-rose-200' },
  error: { label: 'Connection Error', badge: 'danger', ring: 'border-rose-500' },
};

export default function VoiceSessionPanel({
  sessionActive = false,
  state = 'idle',
  latencyMetrics = {},
  analyserNode = null,
  isMuted = false,
  onToggleSession,
  onToggleMute,
  onInterrupt,
}) {
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    let interval = null;
    if (sessionActive) {
      interval = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setDuration(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [sessionActive]);

  const formatTimer = (totalSec) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const currentCfg = STATE_CONFIG[state] || STATE_CONFIG.idle;

  return (
    <div className={`p-6 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-6 text-center ${currentCfg.ring} transition-all`}>
      {/* Top Session Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              sessionActive
                ? state === 'user_speaking'
                  ? 'bg-emerald-500 animate-ping'
                  : state === 'ai_speaking'
                  ? 'bg-[#C49A52] animate-pulse'
                  : 'bg-[#315E91] animate-pulse'
                : 'bg-slate-300'
            }`}
          />
          <span className="font-bold text-[#14243A] text-xs">
            {currentCfg.label}
          </span>
        </div>

        <div className="flex items-center gap-3 text-slate-500 text-[11px] font-mono">
          {sessionActive && (
            <span className="flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded">
              <Clock className="w-3 h-3 text-slate-400" />
              <span>{formatTimer(duration)}</span>
            </span>
          )}

          {latencyMetrics.timeToFirstAudioMs && (
            <span className="flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
              <Zap className="w-3 h-3 text-emerald-600" />
              <span>{latencyMetrics.timeToFirstAudioMs}ms TTFA</span>
            </span>
          )}
        </div>
      </div>

      {/* Visualizer Canvas */}
      <AudioVisualizer
        analyserNode={analyserNode}
        isActive={sessionActive}
        state={state}
      />

      {/* Central Microphone Controls */}
      <MicrophoneControl
        isSessionActive={sessionActive}
        isMuted={isMuted}
        state={state}
        onToggleSession={onToggleSession}
        onToggleMute={onToggleMute}
        onInterrupt={onInterrupt}
      />

      {/* Conversational Prompt Hint */}
      <div className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed pt-2">
        {!sessionActive ? (
          <p>Tap the microphone to begin conversational legal inquiry with real-time barge-in capability.</p>
        ) : state === 'ai_speaking' ? (
          <p className="text-[#C49A52] font-medium">
            AI is speaking. Simply talk over to interrupt naturally, or tap Interrupt.
          </p>
        ) : state === 'user_speaking' ? (
          <p className="text-emerald-700 font-medium">
            Listening to your legal inquiry...
          </p>
        ) : (
          <p>Speak naturally. Background noise suppression and Silero VAD are active.</p>
        )}
      </div>
    </div>
  );
}
