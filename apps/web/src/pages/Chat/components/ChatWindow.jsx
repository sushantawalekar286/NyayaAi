import React, { useRef, useEffect } from 'react';
import {
  Scale,
  FolderGit2,
  Trash2,
  Sparkles,
  ShieldAlert,
  ChevronDown,
  Info,
  BookOpen,
} from 'lucide-react';
import ChatMessage from './ChatMessage';
import ChatInput from './ChatInput';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';

export default function ChatWindow({
  conversation,
  messages = [],
  inputMessage,
  onInputChange,
  onSendMessage,
  onStopGeneration,
  onRegenerateMessage,
  isGenerating = false,
  streamingMessageId = null,
  onOpenCaseSelector,
  onOpenSources,
  onClearMessages,
}) {
  const messagesEndRef = useRef(null);

  // Auto-scroll on new messages or tokens
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isGenerating]);

  const samplePrompts = [
    {
      title: 'Section 41A vs 35 BNSS Notice',
      text: 'What are the mandatory guidelines for arrest notice under Section 41A CrPC and Section 35 BNSS for offenses punishable up to 7 years?',
    },
    {
      title: 'Anticipatory Bail Threshold',
      text: 'What legal factors and statutory conditions must a court consider when granting anticipatory bail under Indian criminal law?',
    },
    {
      title: 'Right to Privacy & Proportionality',
      text: 'How does the three-fold proportionality test under K.S. Puttaswamy apply to state interception of electronic records?',
    },
    {
      title: 'Overruling of M.P. Sharma',
      text: 'Explain how the 9-judge bench in Puttaswamy overruled M.P. Sharma regarding Article 20(3) and search-and-seizure.',
    },
  ];

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/50 overflow-hidden">
      {/* Thread Header */}
      <div className="p-3.5 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shadow-2xs shrink-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-bold text-[#14243A] text-sm truncate">
              {conversation?.title || 'Legal Research Assistant'}
            </h2>
            <Badge variant="primary" size="sm" className="hidden sm:inline-flex">
              {conversation?.category || 'General'}
            </Badge>
          </div>

          {/* Case Context Linker Pill */}
          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
            <button
              type="button"
              onClick={onOpenCaseSelector}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer transition-colors text-[11px]"
            >
              <FolderGit2 className="w-3 h-3 text-[#315E91]" />
              <span className="truncate max-w-[200px]">
                {conversation?.caseId
                  ? conversation.caseId.title || 'Linked Case Dossier'
                  : 'Link Case Dossier'}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>
          </div>
        </div>

        {/* Clear Thread Action */}
        {messages.length > 0 && onClearMessages && (
          <Button
            variant="ghost"
            size="xs"
            onClick={onClearMessages}
            className="text-slate-400 hover:text-rose-600 flex items-center gap-1"
            title="Clear thread messages"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </Button>
        )}
      </div>

      {/* Advisory Legal Disclaimer Strip */}
      <div className="px-4 py-1.5 bg-amber-50/70 border-b border-amber-200/60 flex items-center justify-between text-[10px] text-amber-900 shrink-0">
        <span className="flex items-center gap-1.5 truncate">
          <ShieldAlert className="w-3.5 h-3.5 text-[#C49A52] shrink-0" />
          <span>
            Automated legal intelligence assistant. Does not substitute for an advocate enrolled with the Bar Council of India.
          </span>
        </span>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto py-8 space-y-6 text-center animate-in fade-in">
            <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-2xs mx-auto flex items-center justify-center text-[#315E91]">
              <Scale className="w-6 h-6 text-[#C49A52]" />
            </div>

            <div className="space-y-1">
              <h3 className="font-bold text-base text-[#14243A]">
                NyayaAI Source-Grounded Legal Chat
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Pose substantive legal questions. Every answer is grounded in the 7 Central Statutory Acts and 6 Landmark Supreme Court authorities.
              </p>
            </div>

            {/* Prompt Suggestion Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left pt-2">
              {samplePrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onInputChange(p.text)}
                  className="p-3 rounded-xl bg-white border border-slate-200 hover:border-[#315E91] text-xs text-slate-700 hover:text-[#14243A] shadow-2xs transition-all cursor-pointer flex flex-col justify-between space-y-1"
                >
                  <span className="font-bold text-[#315E91] text-[11px] flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-[#C49A52]" />
                    <span>{p.title}</span>
                  </span>
                  <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                    {p.text}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => {
            const isLastAssistant =
              m.sender === 'assistant' &&
              idx ===
                messages
                  .map((msg, i) => (msg.sender === 'assistant' ? i : -1))
                  .filter((i) => i !== -1)
                  .pop();
            const isCurrentlyStreaming =
              isGenerating && m._id === streamingMessageId;

            return (
              <ChatMessage
                key={m._id || m.id || idx}
                message={m}
                isLatestAssistant={isLastAssistant}
                isStreaming={isCurrentlyStreaming}
                onRegenerate={
                  onRegenerateMessage
                    ? () => onRegenerateMessage(m._id || m.id)
                    : undefined
                }
                onOpenSources={onOpenSources}
              />
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Message Composition Input */}
      <ChatInput
        value={inputMessage}
        onChange={onInputChange}
        onSend={onSendMessage}
        onStop={onStopGeneration}
        isGenerating={isGenerating}
      />
    </div>
  );
}
