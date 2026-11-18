import React, { useRef, useEffect } from 'react';
import { Send, Square, Sparkles } from 'lucide-react';
import Button from '../../../components/common/Button';

export default function ChatInput({
  value,
  onChange,
  onSend,
  onStop,
  isGenerating = false,
  placeholder = 'Ask any question on Indian criminal law, procedure, evidence, or constitutional jurisprudence...',
}) {
  const textareaRef = useRef(null);

  // Auto-resize textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        160,
        Math.max(44, textareaRef.current.scrollHeight)
      )}px`;
    }
  }, [value]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isGenerating && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="p-3 sm:p-4 bg-white border-t border-slate-200">
      <div className="relative flex items-end gap-2 bg-slate-50 border border-slate-300 rounded-2xl p-2 focus-within:border-[#315E91] focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100 transition-all">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          className="flex-1 bg-transparent border-0 text-xs text-slate-800 placeholder-slate-400 focus:outline-none resize-none py-1.5 px-2 max-h-40 leading-relaxed"
        />

        <div className="flex items-center gap-1.5 shrink-0">
          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              title="Stop generating response"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!value.trim()}
              className={`p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                value.trim()
                  ? 'bg-[#14243A] hover:bg-[#1E3654] text-white shadow-xs'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400 px-2 pt-2">
        <span className="flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[#C49A52]" />
          <span>Grounded in 7 Central Acts & 6 Landmark SC Precedents</span>
        </span>
        <span className="font-mono">Press Enter to send, Shift+Enter for new line</span>
      </div>
    </div>
  );
}
