import React, { useState } from 'react';
import { Copy, Check, ExternalLink, Bookmark, Scale } from 'lucide-react';
import Badge from './Badge';

export default function CitationCard({
  judgment,
  onViewDetails,
  onToggleSave,
  className = '',
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyCitation = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(`${judgment.caseName}, ${judgment.citation}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      onClick={onViewDetails}
      className={`p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all cursor-pointer flex flex-col justify-between ${className}`}
    >
      <div>
        {/* Top Court & Year Tag */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded bg-[#14243A]/5 text-[#14243A]">
              <Scale className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-semibold text-[#315E91] tracking-wide uppercase">
              {judgment.court}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyCitation}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              title="Copy citation"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {onToggleSave && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSave(judgment.id);
                }}
                className={`p-1.5 rounded-lg transition-colors ${
                  judgment.saved
                    ? 'text-[#C49A52] bg-[#C49A52]/10'
                    : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                }`}
                title={judgment.saved ? 'Saved' : 'Save reference'}
              >
                <Bookmark className="w-3.5 h-3.5" fill={judgment.saved ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>
        </div>

        {/* Case Title */}
        <h4 className="text-base font-bold text-[#14243A] leading-snug hover:text-[#315E91] transition-colors mb-1.5">
          {judgment.caseName}
        </h4>

        {/* Citation & Date */}
        <div className="flex items-center gap-2 text-xs text-slate-500 mb-3 font-mono">
          <span className="font-semibold text-slate-700">{judgment.citation}</span>
          <span>&bull;</span>
          <span>{judgment.judgmentDate}</span>
        </div>

        {/* Summary */}
        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-4">
          {judgment.summary}
        </p>

        {/* Relevant Statutory Provisions */}
        {judgment.provisions && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {judgment.provisions.slice(0, 3).map((p, idx) => (
              <span
                key={idx}
                className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium"
              >
                {p}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Footer / CTA */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span className="truncate max-w-[200px] text-slate-400 text-[11px]">
          Bench: {judgment.bench?.split('(')[0] || 'Division Bench'}
        </span>
        <span className="text-[#315E91] font-semibold flex items-center gap-1 hover:underline">
          View Judgment <ExternalLink className="w-3 h-3" />
        </span>
      </div>
    </div>
  );
}
