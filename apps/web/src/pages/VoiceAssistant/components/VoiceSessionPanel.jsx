import React, { useState, useEffect } from 'react';
import {
  Clock,
  Zap,
} from 'lucide-react';
import AudioVisualizer from './AudioVisualizer';
import MicrophoneControl from './MicrophoneControl';

const STATE_CONFIG = {
  idle: { label: 'Ready to Converse', badge: 'secondary', ring: 'border-slate-200' },
  connecting: { label: 'Connecting to Node Gateway...', badge: 'warning', ring: 'border-amber-300 animate-pulse' },
  listening: { label: 'Listening — Speak Naturally', badge: 'primary', ring: 'border-blue-400' },
  recording: { label: 'You Are Speaking...', badge: 'success', ring: 'border-emerald-500 ring-2 ring-emerald-200 animate-pulse' },
  user_speaking: { label: 'You Are Speaking...', badge: 'success', ring: 'border-emerald-500 ring-2 ring-emerald-200' },
  transcribing: { label: 'Processing Speech...', badge: 'warning', ring: 'border-purple-400 animate-pulse' },
  processing: { label: 'Processing Question...', badge: 'warning', ring: 'border-amber-400 animate-pulse' },
  generating: { label: 'NyayaAI Thinking...', badge: 'info', ring: 'border-sky-400 animate-pulse' },
  ai_generating: { label: 'NyayaAI Thinking...', badge: 'info', ring: 'border-sky-400 animate-pulse' },
  speaking: { label: 'NyayaAI Speaking...', badge: 'gold', ring: 'border-[#C49A52] ring-2 ring-amber-200' },
  ai_speaking: { label: 'NyayaAI Speaking...', badge: 'gold', ring: 'border-[#C49A52] ring-2 ring-amber-200' },
  interrupted: { label: 'Interrupted — Listening Next Turn', badge: 'danger', ring: 'border-rose-400 ring-2 ring-rose-200' },
  completed: { label: 'Resuming Listening...', badge: 'success', ring: 'border-emerald-300' },
  muted: { label: 'Microphone Muted', badge: 'secondary', ring: 'border-slate-300' },
  error: { label: 'Voice Assistant Error', badge: 'danger', ring: 'border-rose-500' },
};

export default function VoiceSessionPanel({
  sessionActive = false,
  state = 'idle',
  latencyMetrics = {},
  analyserNode = null,
  isMuted = false,
  isSpeaking = false,
  canReplay = false,
  onToggleSession,
  onToggleMute,
  onInterrupt,
  onReplay,
  onStopSpeaking,
  onManualRecord,
  isRecording = false,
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
                ? state === 'recording' || state === 'user_speaking'
                  ? 'bg-emerald-500 animate-ping'
                  : state === 'speaking' || state === 'ai_speaking'
                  ? 'bg-[#C49A52] animate-pulse'
                  : state === 'transcribing'
                  ? 'bg-purple-500 animate-pulse'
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
        isSpeaking={isSpeaking}
        canReplay={canReplay}
        state={state}
        onToggleSession={onToggleSession}
        onToggleMute={onToggleMute}
        onInterrupt={onInterrupt}
        onReplay={onReplay}
        onStopSpeaking={onStopSpeaking}
        onManualRecord={onManualRecord}
        isRecording={isRecording}
      />

      {/* Conversational Prompt Hint */}
      <div className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed pt-2">
        {!sessionActive ? (
          <p>Start a continuous voice session to converse naturally with NyayaAI.</p>
        ) : state === 'speaking' || state === 'ai_speaking' ? (
          <p className="text-[#C49A52] font-medium">
            NyayaAI is speaking. Start speaking or tap Stop Speaking to interrupt anytime.
          </p>
        ) : state === 'recording' || state === 'user_speaking' ? (
          <p className="text-emerald-700 font-medium">
            Listening to your speech... Pause briefly when finished (or tap Send Now).
          </p>
        ) : state === 'transcribing' ? (
          <p className="text-purple-700 font-medium">
            Processing your spoken audio via local Whisper...
          </p>
        ) : state === 'processing' ? (
          <p>Understanding context and preparing legal search...</p>
        ) : state === 'generating' || state === 'ai_generating' ? (
          <p>NyayaAI is reasoning across Indian law. You can interrupt this turn anytime.</p>
        ) : state === 'completed' ? (
          <p>Turn complete. Resuming listening automatically...</p>
        ) : state === 'muted' ? (
          <p>The microphone is muted. Unmute it when you are ready to continue speaking.</p>
        ) : state === 'error' ? (
          <p>Resolve the error displayed above, then tap the mic to resume.</p>
        ) : (
          <p>Microphone active — speak your legal question or follow-up naturally.</p>
        )}
      </div>
    </div>
  );
}
