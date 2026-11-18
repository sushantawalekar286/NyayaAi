import React, { useState } from 'react';
import {
  Scale,
  User,
  Copy,
  Check,
  RotateCcw,
  BookOpen,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  ShieldAlert,
  Clock,
  Square,
  AlertCircle,
} from 'lucide-react';
import Badge from '../../../components/common/Badge';

export default function ChatMessage({
  message,
  isLatestAssistant = false,
  isStreaming = false,
  onRegenerate,
  onOpenSources,
}) {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState(message.feedback || 'none');

  const isUser = message.sender === 'user';
  const isAssistant = message.sender === 'assistant';

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFeedback = (type) => {
    setFeedback((prev) => (prev === type ? 'none' : type));
  };

  const formattedTime = message.createdAt
    ? new Date(message.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div
      className={`flex gap-3 text-xs ${
        isUser ? 'justify-end' : 'justify-start'
      } animate-in fade-in duration-150`}
    >
      {/* Assistant Avatar */}
      {isAssistant && (
        <div className="w-8 h-8 rounded-xl bg-[#14243A] text-white flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
          <Scale className="w-4 h-4 text-[#C49A52]" />
        </div>
      )}

      {/* Message Body Container */}
      <div
        className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-4 space-y-3 ${
          isUser
            ? 'bg-[#14243A] text-white rounded-tr-sm shadow-xs'
            : 'bg-white text-slate-800 border border-slate-200/90 rounded-tl-sm shadow-2xs'
        }`}
      >
        {/* User Content */}
        {isUser && (
          <div className="space-y-1.5">
            <p className="whitespace-pre-wrap leading-relaxed text-slate-100">{message.content}</p>
            <div className="flex justify-end text-[10px] text-slate-400 font-mono">
              <span>{formattedTime}</span>
            </div>
          </div>
        )}

        {/* Assistant Content */}
        {isAssistant && (
          <div className="space-y-3">
            {/* Main Text Content */}
            <div className="whitespace-pre-wrap leading-relaxed space-y-2">
              {message.content}
              {isStreaming && (
                <span className="inline-block w-2 h-4 bg-[#C49A52] ml-1 animate-pulse align-middle" />
              )}
            </div>

            {/* Generation Status Indicator if stopped */}
            {message.generationStatus === 'stopped' && (
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-1.5">
                <Square className="w-3 h-3 text-amber-600" />
                <span>AI response generation was stopped by user.</span>
              </div>
            )}

            {/* Key Takeaways */}
            {message.keyPoints && message.keyPoints.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Key Legal Takeaways:
                </span>
                <ul className="space-y-1 text-[11px] text-slate-700">
                  {message.keyPoints.map((pt, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-[#315E91] font-bold">&bull;</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Relevant Statutory Provisions */}
            {message.relevantSections && message.relevantSections.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Applicable Statutory Provisions:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {message.relevantSections.map((sec, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-mono text-[11px] border border-slate-200"
                    >
                      <strong>{sec.act}</strong>: {sec.section}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Judicial Citations */}
            {message.citations && message.citations.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Authoritative Precedents:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {message.citations.map((c, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md bg-blue-50 text-[#315E91] text-[11px] border border-blue-200 font-medium"
                    >
                      {c.title} {c.citation ? `[${c.citation}]` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Mandatory Legal Disclaimer */}
            <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-100 flex items-start gap-1.5 italic">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <span>
                {message.disclaimer ||
                  'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.'}
              </span>
            </div>

            {/* Action Bar */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-slate-400">
              <div className="flex items-center gap-1">
                {/* View Sources Button */}
                {((message.sourcesUsed && message.sourcesUsed.length > 0) ||
                  (message.citations && message.citations.length > 0)) && (
                  <button
                    type="button"
                    onClick={() => onOpenSources(message)}
                    className="text-[11px] font-semibold text-[#315E91] hover:text-[#14243A] flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3" />
                    <span>
                      Sources ({message.sourcesUsed?.length || 0})
                    </span>
                  </button>
                )}

                {/* Copy Button */}
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-1 text-[11px]"
                  title="Copy response"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                {/* Regenerate Button */}
                {isLatestAssistant && onRegenerate && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-1 text-[11px]"
                    title="Regenerate legal answer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Regenerate</span>
                  </button>
                )}
              </div>

              {/* Timestamp & Feedback */}
              <div className="flex items-center gap-2 text-[10px]">
                <button
                  type="button"
                  onClick={() => handleFeedback('like')}
                  className={`p-1 rounded hover:bg-slate-100 ${
                    feedback === 'like' ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  <ThumbsUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback('dislike')}
                  className={`p-1 rounded hover:bg-slate-100 ${
                    feedback === 'dislike' ? 'text-rose-600' : 'text-slate-400'
                  }`}
                >
                  <ThumbsDown className="w-3 h-3" />
                </button>
                <span>{formattedTime}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* User Avatar */}
      {isUser && (
        <div className="w-8 h-8 rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
          <User className="w-4 h-4" />
        </div>
      )}
    </div>
  );
}
