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

function renderInlineMarkdown(text) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index} className="px-1 py-0.5 rounded bg-slate-100 font-mono text-[10px]">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

function renderLegalMarkdown(content) {
  const lines = String(content || '').split('\n');
  const elements = [];
  let bulletItems = [];

  const flushBullets = () => {
    if (bulletItems.length) {
      elements.push(
        <ul key={`ul-${elements.length}`} className="list-disc pl-5 space-y-1 text-slate-700">
          {bulletItems.map((item, index) => <li key={index}>{renderInlineMarkdown(item)}</li>)}
        </ul>
      );
      bulletItems = [];
    }
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushBullets();
      return;
    }

    if (/^#{1,3}\s/.test(trimmed)) {
      flushBullets();
      const level = (trimmed.match(/^#+/) || [''])[0].length;
      const text = trimmed.replace(/^#+\s*/, '');
      const className = level === 1
        ? 'text-base font-bold text-[#14243A] pt-2'
        : level === 2
          ? 'text-sm font-bold text-[#14243A] pt-3 pb-1 border-b border-slate-100'
          : 'text-xs font-bold text-[#315E91] pt-2';
      elements.push(<div key={index} className={className}>{renderInlineMarkdown(text)}</div>);
    } else if (/^[-*]\s/.test(trimmed)) {
      bulletItems.push(trimmed.replace(/^[-*]\s*/, ''));
    } else if (/^\d+[.)]\s/.test(trimmed)) {
      flushBullets();
      elements.push(
        <div key={index} className="flex gap-2">
          <span className="font-bold text-[#315E91]">{trimmed.match(/^\d+/)?.[0]}.</span>
          <span>{renderInlineMarkdown(trimmed.replace(/^\d+[.)]\s*/, ''))}</span>
        </div>
      );
    } else if (trimmed.startsWith('>')) {
      flushBullets();
      elements.push(
        <blockquote key={index} className="border-l-2 border-[#C49A52] pl-3 py-1 text-slate-600 italic">
          {renderInlineMarkdown(trimmed.replace(/^>\s*/, ''))}
        </blockquote>
      );
    } else {
      flushBullets();
      elements.push(<p key={index} className="leading-relaxed">{renderInlineMarkdown(trimmed)}</p>);
    }
  });
  flushBullets();
  return <div className="space-y-1.5">{elements}</div>;
}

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
            <div className="leading-relaxed space-y-2">
              {renderLegalMarkdown(message.content)}
              {isStreaming && (
                <span className="inline-block w-2 h-4 bg-[#C49A52] ml-1 animate-pulse align-middle" />
              )}
            </div>

            {/* Generation Status Indicator if stopped or failed */}
            {message.generationStatus === 'stopped' && (
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-1.5">
                <Square className="w-3 h-3 text-amber-600" />
                <span>AI response generation was stopped by user.</span>
              </div>
            )}
            {message.generationStatus === 'failed' && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>Response generation failed or was interrupted before completion.</span>
                </div>
                {onRegenerate && !isStreaming && (
                  <button
                    type="button"
                    onClick={() => onRegenerate(message._id)}
                    className="px-2 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-900 font-semibold cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                )}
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
                      className="px-2 py-0.5 rounded-md bg-blue-50 text-[#315E91] text-[11px] border border-blue-200 font-medium inline-flex items-center gap-1.5"
                    >
                      <span>{c.title} {c.citation ? `[${c.citation}]` : ''}</span>
                      {c.verificationStatus === 'PENDING_VERIFICATION' && (
                        <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                          PENDING VERIFICATION
                        </span>
                      )}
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
                      Sources ({(message.sourcesUsed?.length || 0) + (message.citations?.length || 0)})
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
