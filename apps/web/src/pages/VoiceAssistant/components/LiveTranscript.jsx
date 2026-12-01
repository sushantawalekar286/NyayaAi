import React, { useRef, useEffect } from 'react';
import {
  Scale,
  User,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
} from 'lucide-react';
import Badge from '../../../components/common/Badge';

export default function LiveTranscript({
  turns = [],
  partialTranscript = '',
  state = 'idle',
  visualSources = null,
}) {
  const transcriptEndRef = useRef(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, partialTranscript, visualSources]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 flex flex-col h-80 sm:h-96">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 text-xs text-slate-500 shrink-0">
        <span className="font-bold text-[#14243A] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-[#315E91]" />
          <span>Real-Time Conversational Transcript</span>
        </span>
        <span className="font-mono text-[11px]">
          {turns.length} Turn{turns.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Transcript Turns Feed */}
      <div className="flex-1 overflow-y-auto py-3 space-y-3.5 text-xs">
        {turns.length === 0 && !partialTranscript && (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 space-y-2 p-6">
            <Scale className="w-8 h-8 text-slate-300" />
            <p>Voice conversation transcript will appear here in real time.</p>
            <p className="text-[11px] text-slate-400">
              Start by tapping the microphone or speaking a legal question.
            </p>
          </div>
        )}

        {turns.map((turn, idx) => {
          const isUser = turn.role === 'user';
          return (
            <div
              key={turn.turnId || idx}
              className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'} animate-in fade-in duration-150`}
            >
              {!isUser && (
                <div className="w-6 h-6 rounded-lg bg-[#14243A] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Scale className="w-3.5 h-3.5 text-[#C49A52]" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl p-3 space-y-1.5 ${
                  isUser
                    ? 'bg-[#14243A] text-white rounded-tr-sm'
                    : 'bg-slate-50 text-slate-800 border border-slate-200/80 rounded-tl-sm'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className={`font-bold ${isUser ? 'text-slate-300' : 'text-[#315E91]'}`}>
                    {isUser ? 'You' : 'NyayaAI Voice Assistant'}
                  </span>
                  {turn.timestamp && (
                    <span className="text-slate-400 font-mono">
                      {new Date(
                        typeof turn.timestamp === 'number'
                          ? turn.timestamp * 1000
                          : turn.timestamp
                      ).toLocaleTimeString([], {
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  )}
                </div>

                <p className="whitespace-pre-wrap leading-relaxed">{turn.transcript}</p>

                {/* Turn Sources if attached */}
                {turn.sources && turn.sources.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200/60 flex flex-wrap gap-1">
                    {turn.sources.slice(0, 3).map((s, sIdx) => (
                      <span
                        key={sIdx}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200 font-mono"
                      >
                        {s.actShortCode} s. {s.sectionNumber}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {isUser && (
                <div className="w-6 h-6 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          );
        })}

        {/* Interim Partial Speech Preview */}
        {partialTranscript && (
          <div className="flex gap-2.5 justify-end animate-in fade-in">
            <div className="max-w-[85%] rounded-2xl p-3 bg-blue-50 border border-blue-200 text-slate-800 rounded-tr-sm">
              <span className="text-[10px] font-bold text-[#315E91] block mb-1">
                Transcribing Speech...
              </span>
              <p className="italic text-slate-600">{partialTranscript}</p>
            </div>
            <div className="w-6 h-6 rounded-lg bg-blue-100 text-[#315E91] flex items-center justify-center shrink-0 mt-0.5 animate-pulse">
              <User className="w-3.5 h-3.5" />
            </div>
          </div>
        )}

        <div ref={transcriptEndRef} />
      </div>

      {/* Visual Sources Accordion at bottom */}
      {visualSources && (
        <div className="pt-2.5 border-t border-slate-100 shrink-0 text-xs">
          <div className="flex items-center justify-between mb-1 text-[11px] font-bold text-[#14243A]">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#C49A52]" />
              <span>Grounded Legal Authorities:</span>
            </span>
            <span className="text-slate-400 font-mono">Visual Citations</span>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
            {visualSources.sources?.slice(0, 4).map((s, idx) => (
              <span
                key={idx}
                className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-mono"
              >
                {s.actShortCode} Section {s.sectionNumber} ({s.sourceFile || 'Gazette'})
              </span>
            ))}
            {visualSources.citations?.map((c, idx) => (
              <span
                key={idx}
                className="text-[10px] px-2 py-0.5 rounded-md bg-blue-50 text-[#315E91] border border-blue-200 font-medium"
              >
                {c.title}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
