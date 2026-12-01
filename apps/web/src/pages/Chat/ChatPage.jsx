import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Menu,
  Sparkles,
  ShieldAlert,
  Activity,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import ChatSidebar from './components/ChatSidebar';
import ChatWindow from './components/ChatWindow';
import ChatSourcePanel from './components/ChatSourcePanel';
import CaseContextSelector from './components/CaseContextSelector';
import { useAuth } from '../../features/auth/useAuth';
import chatService from '../../services/chat.service';

export default function ChatPage() {
  const { user } = useAuth();
  const location = useLocation();

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [caseSelectorOpen, setCaseSelectorOpen] = useState(false);
  const [sourcePanelMessage, setSourcePanelMessage] = useState(null);

  // Streaming & Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState(null);
  const streamAbortControllerRef = useRef(null);
  const activeAssistantMsgIdRef = useRef(null);

  // Live Diagnostics Panel (Phase 11 Debugging requirement)
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState({
    apiStatus: 'Not checked',
    nodeStatus: 'Not checked',
    pythonStatus: 'Not checked',
    sseEventsCount: 0,
    tokensReceived: 0,
    generationStatus: 'idle',
    lastError: null,
  });

  // 1. Load user conversations on mount
  useEffect(() => {
    fetchConversations();
  }, [user]);

  const fetchConversations = async () => {
    try {
      const list = await chatService.getConversations();
      if (Array.isArray(list)) {
        setConversations(list);
        if (list.length > 0 && !activeConvId) {
          setActiveConvId(list[0]._id || list[0].id);
        }
      }
    } catch (err) {
      console.warn('Failed to load conversations from server:', err);
      setDiagnostics((prev) => ({
        ...prev,
        nodeStatus: 'Error loading conversations',
        lastError: err.message,
      }));
    }
  };

  // 2. Load messages whenever active conversation changes; abort any in-flight stream
  useEffect(() => {
    if (streamAbortControllerRef.current) {
      streamAbortControllerRef.current.abort();
      streamAbortControllerRef.current = null;
      setIsGenerating(false);
      setStreamingMessageId(null);
    }
    if (activeConvId) {
      loadConversationMessages(activeConvId);
    }
  }, [activeConvId]);

  useEffect(() => {
    return () => {
      if (streamAbortControllerRef.current) {
        streamAbortControllerRef.current.abort();
      }
    };
  }, []);

  const loadConversationMessages = async (convId) => {
    try {
      const res = await chatService.getConversationById(convId);
      const data = res?.data || res;
      setActiveConversation(data.conversation || null);
      setMessages(data.messages || []);
      setDiagnostics((prev) => ({
        ...prev,
        apiStatus: '200 OK',
        nodeStatus: 'Connected',
        lastError: null,
      }));
    } catch (err) {
      console.error('Failed to load messages for conversation:', err);
      setDiagnostics((prev) => ({
        ...prev,
        nodeStatus: 'Error fetching thread',
        lastError: err.message,
      }));
    }
  };

  // 3. Create new conversation
  const handleNewConversation = async (category = 'General') => {
    try {
      const created = await chatService.createConversation({
        title: 'New Legal Inquiry',
        category,
      });
      const convDoc = created?.data || created;
      setConversations((prev) => [convDoc, ...prev]);
      setActiveConvId(convDoc._id || convDoc.id);
      setActiveConversation(convDoc);
      setMessages([]);
    } catch (err) {
      console.error('Failed to create new conversation:', err);
    }
  };

  // 4. Rename conversation
  const handleRenameConversation = async (convId, newTitle) => {
    try {
      const updated = await chatService.updateConversation(convId, { title: newTitle });
      const doc = updated?.data || updated;
      setConversations((prev) =>
        prev.map((c) => ((c._id || c.id) === convId ? { ...c, title: newTitle } : c))
      );
      if (activeConvId === convId) {
        setActiveConversation((prev) => (prev ? { ...prev, title: newTitle } : doc));
      }
    } catch (err) {
      console.error('Failed to rename conversation:', err);
    }
  };

  // 5. Toggle pin
  const handleTogglePin = async (convId, isPinned) => {
    try {
      await chatService.updateConversation(convId, { isPinned });
      setConversations((prev) =>
        prev.map((c) => ((c._id || c.id) === convId ? { ...c, isPinned } : c))
      );
    } catch (err) {
      console.error('Failed to pin conversation:', err);
    }
  };

  // 6. Delete conversation
  const handleDeleteConversation = async (convId) => {
    try {
      await chatService.deleteConversation(convId);
      const remaining = conversations.filter((c) => (c._id || c.id) !== convId);
      setConversations(remaining);
      if (activeConvId === convId) {
        if (remaining.length > 0) {
          setActiveConvId(remaining[0]._id || remaining[0].id);
        } else {
          setActiveConvId(null);
          setActiveConversation(null);
          setMessages([]);
        }
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    }
  };

  // 7. Case context linkage
  const handleSelectCaseContext = async (selectedCase) => {
    if (!activeConvId) return;
    const caseId = selectedCase ? selectedCase._id || selectedCase.id : null;
    try {
      await chatService.updateConversation(activeConvId, { caseId });
      setActiveConversation((prev) => (prev ? { ...prev, caseId: selectedCase } : prev));
      setConversations((prev) =>
        prev.map((c) =>
          (c._id || c.id) === activeConvId ? { ...c, caseId: selectedCase } : c
        )
      );
    } catch (err) {
      console.error('Failed to link case context:', err);
    }
  };

  // 8. Send message with Server-Sent Events (SSE) streaming
  const handleSendMessage = async () => {
    if (!inputMessage.trim() || isGenerating) return;

    let targetConvId = activeConvId;
    if (!targetConvId) {
      // Auto-create initial conversation if none active
      const created = await chatService.createConversation({
        title: inputMessage.trim().slice(0, 50),
        category: 'General',
      });
      const convDoc = created?.data || created;
      targetConvId = convDoc._id || convDoc.id;
      setConversations([convDoc]);
      setActiveConvId(targetConvId);
      setActiveConversation(convDoc);
    }

    const currentQuery = inputMessage.trim();
    setInputMessage('');
    setIsGenerating(true);

    const tempUserMsgId = `user_${Date.now()}`;
    const tempAssistantMsgId = `ast_${Date.now()}`;
    activeAssistantMsgIdRef.current = tempAssistantMsgId;

    // Reset diagnostics for this run
    setDiagnostics((prev) => ({
      ...prev,
      sseEventsCount: 0,
      tokensReceived: 0,
      generationStatus: 'streaming',
      lastError: null,
    }));

    // Optimistically push user message
    setMessages((prev) => [
      ...prev,
      {
        _id: tempUserMsgId,
        sender: 'user',
        content: currentQuery,
        createdAt: new Date().toISOString(),
      },
    ]);

    // Setup streaming abort controller
    const abortController = new AbortController();
    streamAbortControllerRef.current = abortController;
    setStreamingMessageId(tempAssistantMsgId);

    // Placeholder assistant message
    setMessages((prev) => [
      ...prev,
      {
        _id: tempAssistantMsgId,
        sender: 'assistant',
        content: '',
        keyPoints: [],
        relevantSections: [],
        citations: [],
        sourcesUsed: [],
        generationStatus: 'streaming',
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      await chatService.streamMessage(targetConvId, currentQuery, {
        signal: abortController.signal,
        onEvent: () => {
          setDiagnostics((prev) => ({
            ...prev,
            sseEventsCount: prev.sseEventsCount + 1,
          }));
        },
        onStart: (data) => {
          if (data.assistantMessageId) {
            activeAssistantMsgIdRef.current = data.assistantMessageId;
            setStreamingMessageId(data.assistantMessageId);
            setMessages((prev) =>
              prev.map((m) =>
                m._id === tempAssistantMsgId
                  ? { ...m, _id: data.assistantMessageId }
                  : m
              )
            );
          }
        },
        onToken: (token, accumulatedText) => {
          setDiagnostics((prev) => ({
            ...prev,
            tokensReceived: prev.tokensReceived + 1,
          }));

          const activeId = activeAssistantMsgIdRef.current;
          setMessages((prev) =>
            prev.map((m) =>
              m._id === activeId ||
              m._id === tempAssistantMsgId ||
              (m.sender === 'assistant' && m.generationStatus === 'streaming')
                ? { ...m, content: accumulatedText }
                : m
            )
          );
        },
        onSource: (sourceData) => {
          const activeId = activeAssistantMsgIdRef.current;
          setMessages((prev) =>
            prev.map((m) =>
              m._id === activeId ||
              m._id === tempAssistantMsgId ||
              (m.sender === 'assistant' && m.generationStatus === 'streaming')
                ? {
                    ...m,
                    sourcesUsed: sourceData.sourcesUsed || m.sourcesUsed,
                    relevantSections: sourceData.relevantSections || m.relevantSections,
                    keyPoints: sourceData.keyPoints || m.keyPoints,
                    citations: sourceData.citations || m.citations,
                    disclaimer: sourceData.disclaimer || m.disclaimer,
                  }
                : m
            )
          );
        },
        onStatus: (statusData) => {
          setDiagnostics((prev) => ({
            ...prev,
            pythonStatus: statusData.status || prev.pythonStatus,
          }));
        },
        onComplete: (completedMessage) => {
          const activeId = activeAssistantMsgIdRef.current;
          if (completedMessage) {
            setMessages((prev) =>
              prev.map((m) =>
                m._id === activeId ||
                m._id === tempAssistantMsgId ||
                (m.sender === 'assistant' && m.generationStatus === 'streaming')
                  ? {
                      ...completedMessage,
                      generationStatus:
                        completedMessage.generationStatus === 'failed' ? 'failed' : 'completed',
                    }
                  : m
              )
            );
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m._id === activeId ||
                m._id === tempAssistantMsgId ||
                (m.sender === 'assistant' && m.generationStatus === 'streaming')
                  ? { ...m, generationStatus: 'completed' }
                  : m
              )
            );
          }
          setIsGenerating(false);
          setStreamingMessageId(null);
          const finalStatus =
            completedMessage?.generationStatus === 'failed' ? 'failed' : 'completed';
          setDiagnostics((prev) => ({
            ...prev,
            generationStatus: finalStatus,
            lastError: finalStatus === 'failed' ? 'Live legal generation unavailable' : null,
          }));
          fetchConversations();
        },
        onError: (err) => {
          console.error('Chat stream error:', err);
          const activeId = activeAssistantMsgIdRef.current;
          setMessages((prev) =>
            prev.map((m) =>
              m._id === activeId ||
              m._id === tempAssistantMsgId ||
              (m.sender === 'assistant' && m.generationStatus === 'streaming')
                ? {
                    ...m,
                    content: m.content || `AI generation encountered an issue: ${err.message || 'Please try again.'}`,
                    generationStatus: 'failed',
                  }
                : m
            )
          );
          setDiagnostics((prev) => ({
            ...prev,
            generationStatus: 'failed',
            lastError: err.message || 'Streaming failed',
          }));
          setIsGenerating(false);
          setStreamingMessageId(null);
        },
      });
    } catch (err) {
      console.warn('Stream ended or error caught:', err);
      const activeId = activeAssistantMsgIdRef.current;
      const wasAborted = abortController.signal.aborted;
      setMessages((prev) =>
        prev.map((m) =>
          m._id === activeId ||
          m._id === tempAssistantMsgId ||
          (m.sender === 'assistant' && m.generationStatus === 'streaming')
            ? {
                ...m,
                content: m.content || `Request failed: ${err.message || 'Connection lost'}`,
                generationStatus: wasAborted ? 'stopped' : 'failed',
              }
            : m
        )
      );
      setDiagnostics((prev) => ({
        ...prev,
        generationStatus: wasAborted ? 'stopped' : 'failed',
        lastError: wasAborted ? null : err.message || 'Connection lost',
      }));
      setIsGenerating(false);
      setStreamingMessageId(null);
    }
  };

  // 9. Stop generation
  const handleStopGeneration = async () => {
    if (streamAbortControllerRef.current) {
      streamAbortControllerRef.current.abort();
    }
    if (activeConvId) {
      try {
        await chatService.stopGeneration(activeConvId);
      } catch (err) {
        console.warn('Stop generation request failed:', err);
      }
    }
    const activeId = activeAssistantMsgIdRef.current;
    setMessages((prev) =>
      prev.map((m) =>
        m._id === activeId || (m.sender === 'assistant' && m.generationStatus === 'streaming')
          ? { ...m, generationStatus: 'stopped' }
          : m
      )
    );
    setIsGenerating(false);
    setStreamingMessageId(null);
    setDiagnostics((prev) => ({
      ...prev,
      generationStatus: 'stopped',
    }));
  };

  // 10. Regenerate response
  const handleRegenerateMessage = async (messageId) => {
    if (!activeConvId || isGenerating) return;
    setIsGenerating(true);
    setStreamingMessageId(messageId);
    activeAssistantMsgIdRef.current = messageId;

    // Reset message to streaming
    setMessages((prev) =>
      prev.map((m) =>
        m._id === messageId
          ? { ...m, content: '', generationStatus: 'streaming' }
          : m
      )
    );

    try {
      const res = await chatService.regenerateMessage(activeConvId, messageId);
      const updated = res?.data || res;
      const finalStatus =
        updated?.generationStatus === 'failed' || updated?.status === 'live_generation_unavailable'
          ? 'failed'
          : 'completed';
      setMessages((prev) =>
        prev.map((m) => (m._id === messageId ? { ...updated, generationStatus: finalStatus } : m))
      );
      setDiagnostics((prev) => ({
        ...prev,
        generationStatus: finalStatus,
        lastError: finalStatus === 'failed' ? 'Live legal generation unavailable' : null,
      }));
    } catch (err) {
      console.error('Failed to regenerate message:', err);
      setMessages((prev) =>
        prev.map((m) =>
          m._id === messageId
            ? { ...m, content: `Regeneration failed: ${err.message || 'Error'}`, generationStatus: 'failed' }
            : m
        )
      );
      setDiagnostics((prev) => ({
        ...prev,
        generationStatus: 'failed',
        lastError: err.message,
      }));
    } finally {
      setIsGenerating(false);
      setStreamingMessageId(null);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-4.5rem)] overflow-hidden bg-white border border-slate-200/90 rounded-2xl shadow-2xs relative">
      {/* Diagnostics Bar Toggle (Top strip) */}
      <div className="bg-slate-900 text-slate-300 text-[11px] px-3 py-1 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 font-mono">
            <span className={`w-2 h-2 rounded-full ${isGenerating ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`} />
            <span>Chat generation: {isGenerating ? 'Streaming' : diagnostics.generationStatus}</span>
          </span>
          <span className="hidden sm:inline text-slate-500">|</span>
          <span className="hidden sm:inline text-slate-400">Tokens: {diagnostics.tokensReceived}</span>
          <span className="hidden sm:inline text-slate-400">SSE Events: {diagnostics.sseEventsCount}</span>
          {diagnostics.lastError && (
            <span className="text-rose-400 flex items-center gap-1 font-mono truncate max-w-xs">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span className="truncate">{diagnostics.lastError}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowDiagnostics(!showDiagnostics)}
          className="text-slate-400 hover:text-white flex items-center gap-1 font-mono text-[10px] cursor-pointer"
        >
          <Activity className="w-3 h-3 text-[#C49A52]" />
          <span>{showDiagnostics ? 'Hide Diagnostics' : 'Diagnostics'}</span>
          {showDiagnostics ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {/* Expanded Diagnostics Panel */}
      {showDiagnostics && (
        <div className="bg-slate-950 text-slate-200 p-3 text-xs border-b border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
          <div className="p-2 rounded bg-slate-900 border border-slate-800">
            <div className="text-slate-400 text-[10px]">Node API Gateway</div>
            <div className="text-emerald-400 font-semibold">{diagnostics.nodeStatus}</div>
          </div>
          <div className="p-2 rounded bg-slate-900 border border-slate-800">
            <div className="text-slate-400 text-[10px]">AI Pipeline Status</div>
            <div className="text-sky-400 font-semibold">{diagnostics.pythonStatus}</div>
          </div>
          <div className="p-2 rounded bg-slate-900 border border-slate-800">
            <div className="text-slate-400 text-[10px]">Generation Status</div>
            <div className={`font-semibold ${diagnostics.generationStatus === 'streaming' ? 'text-amber-400' : diagnostics.generationStatus === 'failed' ? 'text-rose-400' : 'text-emerald-400'}`}>
              {diagnostics.generationStatus}
            </div>
          </div>
          <div className="p-2 rounded bg-slate-900 border border-slate-800">
            <div className="text-slate-400 text-[10px]">Last Error</div>
            <div className="text-slate-300 truncate" title={diagnostics.lastError || 'None'}>
              {diagnostics.lastError || 'None'}
            </div>
          </div>
        </div>
      )}

      {/* Main Layout Area */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Mobile Toggle */}
        <button
          type="button"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="md:hidden absolute top-3 left-3 z-30 p-2 rounded-xl bg-white border border-slate-200 text-slate-700 shadow-xs cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* Sidebar */}
        <ChatSidebar
          conversations={conversations}
          activeConvId={activeConvId}
          onSelectConversation={(cId) => setActiveConvId(cId)}
          onNewConversation={handleNewConversation}
          onRenameConversation={handleRenameConversation}
          onDeleteConversation={handleDeleteConversation}
          onTogglePin={handleTogglePin}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        {/* Main Chat Window */}
        <ChatWindow
          conversation={activeConversation}
          messages={messages}
          inputMessage={inputMessage}
          onInputChange={setInputMessage}
          onSendMessage={handleSendMessage}
          onStopGeneration={handleStopGeneration}
          onRegenerateMessage={handleRegenerateMessage}
          isGenerating={isGenerating}
          streamingMessageId={streamingMessageId}
          onOpenCaseSelector={() => setCaseSelectorOpen(true)}
          onOpenSources={(m) => setSourcePanelMessage(m)}
          onClearMessages={() => setMessages([])}
        />

        {/* Case Context Selector Modal */}
        {caseSelectorOpen && (
          <CaseContextSelector
            isOpen={caseSelectorOpen}
            onClose={() => setCaseSelectorOpen(false)}
            selectedCaseId={activeConversation?.caseId?._id || activeConversation?.caseId}
            onSelectCase={handleSelectCaseContext}
          />
        )}

        {/* Slide-out Source Inspection Panel */}
        {sourcePanelMessage && (
          <ChatSourcePanel
            isOpen={Boolean(sourcePanelMessage)}
            onClose={() => setSourcePanelMessage(null)}
            message={sourcePanelMessage}
          />
        )}
      </div>
    </div>
  );
}