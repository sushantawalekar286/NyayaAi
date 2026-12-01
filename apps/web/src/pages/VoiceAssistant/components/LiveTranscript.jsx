import React, { useEffect, useRef } from 'react';
import { Mic, Scale } from 'lucide-react';

export default function LiveTranscript({
  turns = [],
  partialTranscript = '',
  state = 'idle',
  sessionActive = false,
}) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, partialTranscript, state]);

  // Minimal welcome state before conversation begins
  if (turns.length === 0 && !partialTranscript) {
    const isSpeakingOrActive = sessionActive;
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10">
        <div
          className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 transition-all duration-300 ${
            isSpeakingOrActive
              ? 'bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/70'
              : 'bg-slate-100 text-[#14243A]'
          }`}
        >
          {isSpeakingOrActive ? (
            <Mic className="w-9 h-9 animate-pulse" />
          ) : (
            <Scale className="w-9 h-9 text-[#C49A52]" />
          )}
        </div>
        <h2 className="text-lg font-semibold text-[#14243A] mb-2">
          {isSpeakingOrActive ? 'I am listening' : 'Start a voice conversation'}
        </h2>
        <p className="text-sm text-slate-500 max-w-md leading-relaxed">
          {isSpeakingOrActive
            ? 'Speak your legal question naturally. Pause briefly when you finish and Nyaya AI will reply aloud.'
            : 'Ask a legal question, share details of your situation, or follow up naturally without clicking between turns.'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-5">
      {turns.map((turn, idx) => {
        const isUser = turn.role === 'user';
        return (
          <div
            key={turn.turnId || idx}
            className={`flex items-end gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            {!isUser && (
              <div className="w-8 h-8 rounded-full bg-[#14243A] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Scale className="w-4 h-4 text-[#C49A52]" />
              </div>
            )}

            <div
              className={`max-w-[82%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                isUser
                  ? 'bg-[#14243A] text-white rounded-br-sm shadow-xs'
                  : 'bg-slate-50 text-slate-800 border border-slate-200/80 rounded-bl-sm'
              }`}
            >
              <p className="whitespace-pre-wrap">{turn.transcript}</p>

              {!isUser && Array.isArray(turn.sources) && turn.sources.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap gap-1.5">
                  {turn.sources.slice(0, 3).map((src, sIdx) => (
                    <span
                      key={sIdx}
                      className="text-[11px] px-2 py-0.5 rounded-full bg-white text-slate-600 border border-slate-200"
                    >
                      {src.actShortCode} Sec. {src.sectionNumber}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Live spoken / transcribing preview */}
      {partialTranscript && (
        <div className="flex justify-end">
          <div className="max-w-[82%] sm:max-w-[75%] rounded-2xl rounded-br-sm px-4 py-3 bg-[#315E91]/10 border border-[#315E91]/25 text-slate-700 text-sm italic">
            {partialTranscript}
          </div>
        </div>
      )}

      {/* Subtle streaming/thinking indicator before first AI token arrives */}
      {(state === 'generating' || state === 'ai_generating') &&
        turns[turns.length - 1]?.role !== 'assistant' && (
          <div className="flex items-end gap-3 justify-start">
            <div className="w-8 h-8 rounded-full bg-[#14243A] text-white flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4 text-[#C49A52]" />
            </div>
            <div className="rounded-2xl rounded-bl-sm px-4 py-3 bg-slate-50 border border-slate-200/80 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" />
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:300ms]" />
            </div>
          </div>
        )}

      <div ref={bottomRef} />
    </div>
  );
}
