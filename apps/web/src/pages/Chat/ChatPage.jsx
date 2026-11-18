import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Menu,
  Sparkles,
  ShieldAlert,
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
    }
  };

  // 2. Load messages whenever active conversation changes
  useEffect(() => {
    if (activeConvId) {
      loadConversationMessages(activeConvId);
    }
  }, [activeConvId]);

  const loadConversationMessages = async (convId) => {
    try {
      const res = await chatService.getConversationById(convId);
      if (res && res.conversation) {
        setActiveConversation(res.conversation);
        setMessages(res.messages || []);
      }
    } catch (err) {
      console.error('Failed to load conversation details:', err);
    }
  };

  // 3. Create a new conversation
  const handleNewConversation = async () => {
    try {
      const newConv = await chatService.createConversation({
        title: 'New Legal Inquiry',
        category: selectedCategory !== 'All' ? selectedCategory : 'General',
      });
      if (newConv) {
        const convDoc = newConv.data || newConv;
        setConversations((prev) => [convDoc, ...prev]);
        setActiveConvId(convDoc._id || convDoc.id);
        setActiveConversation(convDoc);
        setMessages([]);
      }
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
        onStart: (data) => {
          if (data.assistantMessageId) {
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
          setMessages((prev) =>
            prev.map((m) =>
              m._id === tempAssistantMsgId || m._id === streamingMessageId
                ? { ...m, content: accumulatedText }
                : m
            )
          );
        },
        onSource: (sourceData) => {
          setMessages((prev) =>
            prev.map((m) =>
              m._id === tempAssistantMsgId || m._id === streamingMessageId
                ? {
                    ...m,
                    sourcesUsed: sourceData.sourcesUsed || m.sourcesUsed,
                    relevantSections: sourceData.relevantSections || m.relevantSections,
                    keyPoints: sourceData.keyPoints || m.keyPoints,
                  }
                : m
            )
          );
        },
        onComplete: (completedMessage) => {
          if (completedMessage) {
            setMessages((prev) =>
              prev.map((m) =>
                m._id === tempAssistantMsgId || m._id === streamingMessageId
                  ? completedMessage
                  : m
              )
            );
          }
          setIsGenerating(false);
          setStreamingMessageId(null);
          fetchConversations();
        },
        onError: (err) => {
          console.error('Chat stream error:', err);
          setIsGenerating(false);
          setStreamingMessageId(null);
        },
      });
    } catch (err) {
      console.warn('Stream ended or cancelled:', err);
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
    setIsGenerating(false);
    setStreamingMessageId(null);
  };

  // 10. Regenerate response
  const handleRegenerateMessage = async (messageId) => {
    if (!activeConvId || isGenerating) return;
    setIsGenerating(true);
    try {
      const res = await chatService.regenerateMessage(activeConvId, messageId);
      const updated = res?.data || res;
      setMessages((prev) =>
        prev.map((m) => (m._id === messageId ? updated : m))
      );
    } catch (err) {
      console.error('Failed to regenerate message:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-4.5rem)] overflow-hidden bg-white border border-slate-200/90 rounded-2xl shadow-2xs relative">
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
  );
}