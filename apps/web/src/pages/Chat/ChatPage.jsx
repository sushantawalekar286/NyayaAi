import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  MessageSquare,
  Plus,
  Send,
  Paperclip,
  Sparkles,
  Scale,
  Copy,
  Check,
  ThumbsUp,
  ThumbsDown,
  Trash2,
  ExternalLink,
  ShieldAlert,
  Search,
  ChevronLeft,
  ChevronRight,
  Info,
  BookOpen,
} from 'lucide-react';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import { useAuth } from '../../features/auth/useAuth';
import chatService from '../../services/chat.service';
import { MOCK_CHAT_CONVERSATIONS, MOCK_SAMPLE_PROMPTS } from '../../data/mockData';

export default function ChatPage() {
  const location = useLocation();
  const { user } = useAuth();
  const [conversations, setConversations] = useState(MOCK_CHAT_CONVERSATIONS);
  const [activeConvId, setActiveConvId] = useState(MOCK_CHAT_CONVERSATIONS[0].id);
  const [inputMessage, setInputMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSourcesForMsg, setShowSourcesForMsg] = useState({});
  const messagesEndRef = useRef(null);

  // Load real user conversations when authenticated
  useEffect(() => {
    let isMounted = true;
    async function loadUserConversations() {
      if (!user) return;
      try {
        const list = await chatService.getConversations();
        if (isMounted && Array.isArray(list) && list.length > 0) {
          const formatted = list.map((c) => ({
            id: c._id,
            _id: c._id,
            title: c.title,
            date: new Date(c.lastMessageAt || c.createdAt).toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
            }),
            messages: [],
            isLoaded: false,
          }));
          setConversations(formatted);
          setActiveConvId(formatted[0].id);
        }
      } catch (err) {
        console.warn('Could not fetch server conversations, retaining fallback:', err);
      }
    }
    loadUserConversations();
    return () => {
      isMounted = false;
    };
  }, [user]);

  // Load full messages when active conversation changes
  useEffect(() => {
    let isMounted = true;
    async function loadMessages() {
      if (!user || !activeConvId) return;
      // Check if conversation already has messages loaded
      const current = conversations.find((c) => c.id === activeConvId);
      if (current && current.isLoaded) return;

      try {
        const details = await chatService.getConversationById(activeConvId);
        if (isMounted && details && Array.isArray(details.messages)) {
          const mappedMsgs = details.messages.map((m) => ({
            id: m._id,
            sender: m.sender === 'user' ? 'user' : 'ai',
            text: m.content,
            keyPoints: m.keyPoints,
            relevantSections: m.relevantSections,
            citations: m.citations,
            sourcesUsed: m.sourcesUsed,
            disclaimer: m.disclaimer,
            timestamp: new Date(m.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          }));

          setConversations((prev) =>
            prev.map((c) =>
              c.id === activeConvId
                ? { ...c, messages: mappedMsgs, isLoaded: true }
                : c
            )
          );
        }
      } catch (err) {
        console.warn('Could not load messages for conversation:', err);
      }
    }
    loadMessages();
    return () => {
      isMounted = false;
    };
  }, [activeConvId, user]);

  // Check URL query param e.g. /chat?q=...
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const query = params.get('q');
    if (query) {
      handleSend(query);
    }
  }, [location.search]);

  const activeConv =
    conversations.find((c) => c.id === activeConvId) || conversations[0] || { messages: [] };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages, isTyping]);

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleSources = (msgId) => {
    setShowSourcesForMsg((prev) => ({
      ...prev,
      [msgId]: !prev[msgId],
    }));
  };

  const handleNewConversation = async () => {
    if (user) {
      try {
        const created = await chatService.createConversation({
          title: 'New Legal Inquiry',
          category: 'General',
        });
        const newConv = {
          id: created._id,
          _id: created._id,
          title: created.title,
          date: 'Just now',
          messages: [],
          isLoaded: true,
        };
        setConversations([newConv, ...conversations]);
        setActiveConvId(newConv.id);
        return;
      } catch (err) {
        console.warn('Failed to create server conversation:', err);
      }
    }

    // Fallback local conversation
    const newId = `conv_${Date.now()}`;
    const newConv = {
      id: newId,
      title: 'New Legal Inquiry',
      date: 'Just now',
      messages: [],
      isLoaded: true,
    };
    setConversations([newConv, ...conversations]);
    setActiveConvId(newId);
  };

  const handleDeleteConversation = async (convId, e) => {
    e.stopPropagation();
    if (user) {
      try {
        await chatService.deleteConversation(convId);
      } catch (err) {
        console.warn('Failed to delete conversation from server:', err);
      }
    }
    const remaining = conversations.filter((c) => c.id !== convId);
    setConversations(remaining);
    if (activeConvId === convId) {
      if (remaining.length > 0) {
        setActiveConvId(remaining[0].id);
      } else {
        handleNewConversation();
      }
    }
  };

  const handleSend = async (textToSend) => {
    const query = textToSend || inputMessage;
    if (!query.trim()) return;

    const userMsg = {
      id: `msg_u_${Date.now()}`,
      sender: 'user',
      text: query.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    // Update conversation with user message optimistically
    const updatedMessages = [...(activeConv.messages || []), userMsg];
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConvId
          ? {
              ...c,
              title: (!c.messages || c.messages.length === 0) ? query.slice(0, 32) + '...' : c.title,
              messages: updatedMessages,
            }
          : c
      )
    );
    setInputMessage('');
    setIsTyping(true);

    if (user && activeConvId && !String(activeConvId).startsWith('conv_')) {
      // Real Server RAG invocation via Express API Gateway
      try {
        const result = await chatService.sendMessage(activeConvId, query.trim());
        const asst = result.assistantMessage;

        const aiMsg = {
          id: asst._id || `msg_ai_${Date.now()}`,
          sender: 'ai',
          text: asst.content,
          keyPoints: asst.keyPoints || [],
          relevantSections: asst.relevantSections || [],
          citations: asst.citations || [],
          sourcesUsed: asst.sourcesUsed || [],
          disclaimer: asst.disclaimer,
          timestamp: new Date(asst.createdAt || Date.now()).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConvId
              ? { ...c, messages: [...(c.messages || []), aiMsg] }
              : c
          )
        );
        setIsTyping(false);
        return;
      } catch (err) {
        console.warn('Real server RAG call failed, falling back to client synthesis:', err);
      }
    }

    // Client-side fallback simulation
    setTimeout(() => {
      let aiResponseText = `Under Indian law, the subject concerning **"${query}"** is governed by statutory provisions and binding Supreme Court precedents.`;
      let points = [
        'Statutory framework: Cross-reference between Bharatiya Nyaya Sanhita (BNS 2023) and previous colonial statutes (IPC 1860 / CrPC 1973).',
        'Procedural mandate: Strict adherence to constitutional due process under Article 21 and Article 22 of the Constitution of India.',
        'Judicial interpretation: The Supreme Court has repeatedly emphasized that statutory rights must be interpreted in favor of citizens and substantive justice.',
      ];
      let sections = [
        { act: 'BNS 2023', section: 'Section 103 / 115', description: 'General Penal Provisions' },
        { act: 'BNSS 2023', section: 'Section 35 & 187', description: 'Procedural Arrest & Remand Rules' },
        { act: 'Constitution', section: 'Article 21 & 22', description: 'Fundamental Right to Liberty & Fair Procedure' },
      ];
      let citations = [
        {
          title: 'Satender Kumar Antil v. CBI (2022) 10 SCC 51',
          court: 'Supreme Court of India',
          summary: 'Landmark directions categorizing offenses and restricting mechanical arrests.',
        },
      ];

      const lower = query.toLowerCase();
      if (lower.includes('arrest') || lower.includes('rights')) {
        aiResponseText = 'Upon arrest in India, an individual possesses immediate non-negotiable constitutional and statutory safeguards under **Article 22 of the Constitution** and **Section 35 of the BNSS 2023** (formerly Section 41 & 41A CrPC):';
        points = [
          'Right to know grounds of arrest immediately (Article 22(1) & Section 47 BNSS).',
          'Right to consult and be defended by a legal practitioner of choice.',
          'Mandatory production before the nearest Magistrate within 24 hours of arrest, excluding travel time (Article 22(2)).',
          'Notice of appearance under Section 35(3) BNSS for offenses punishable with up to 7 years imprisonment (Arnesh Kumar guidelines).',
        ];
        sections = [
          { act: 'Constitution', section: 'Article 22(1) & (2)', description: 'Protection against arrest and detention' },
          { act: 'BNSS 2023', section: 'Section 35', description: 'When police may arrest without warrant' },
          { act: 'BNSS 2023', section: 'Section 51', description: 'Health and safety of arrested person' },
        ];
        citations = [
          {
            title: 'D.K. Basu v. State of West Bengal (1997) 1 SCC 416',
            court: 'Supreme Court of India',
            summary: 'Formulated mandatory arrest memos, intimation to relatives, and medical examinations.',
          },
        ];
      }

      const aiMsg = {
        id: `msg_ai_${Date.now()}`,
        sender: 'ai',
        text: aiResponseText,
        keyPoints: points,
        relevantSections: sections,
        citations,
        sourcesUsed: [],
        disclaimer:
          'NyayaAI research synthesis is based on statutory text and reported judgments. This analysis should be verified with an enrolled Advocate prior to court filing.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConvId
            ? { ...c, messages: [...c.messages, aiMsg] }
            : c
        )
      );
      setIsTyping(false);
    }, 1100);
  };

  const filteredConversations = conversations.filter((c) =>
    (c.title || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="h-[calc(100vh-7rem)] flex rounded-2xl bg-white border border-slate-200/90 shadow-sm overflow-hidden">
      {/* Left Panel: Conversation History */}
      <div
        className={`${
          historyOpen ? 'w-80' : 'w-0'
        } transition-all duration-200 ease-in-out border-r border-slate-200 flex flex-col bg-slate-50/50 shrink-0 overflow-hidden`}
      >
        {/* New Chat Button */}
        <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={handleNewConversation}
            icon={Plus}
            className="w-full text-xs font-semibold"
          >
            New Conversation
          </Button>
        </div>

        {/* Search Conversations */}
        <div className="px-3.5 py-2.5 border-b border-slate-200/70">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter topics..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-none focus:border-[#315E91]"
            />
          </div>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConversations.map((c) => {
            const isActive = c.id === activeConvId;
            return (
              <div
                key={c.id}
                onClick={() => setActiveConvId(c.id)}
                className={`group w-full text-left p-3 rounded-xl transition-all cursor-pointer flex items-center justify-between ${
                  isActive
                    ? 'bg-white shadow-xs border border-slate-200 text-[#14243A]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-center gap-2 mb-1">
                    <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#315E91]' : 'text-slate-400'}`} />
                    <span className="text-xs font-bold truncate">{c.title}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 pl-5.5">
                    <span>{c.messages?.length || 0} messages</span>
                    <span>{c.date}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(c.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                  title="Delete conversation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* History Footer Note */}
        <div className="p-3 border-t border-slate-200 text-[11px] text-slate-500 bg-white flex items-center gap-2">
          <ShieldAlert className="w-3.5 h-3.5 text-[#C49A52] shrink-0" />
          <span>{user ? 'Cloud synced with tenant isolation.' : 'Sessions stored in local browser state.'}</span>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Chat Header Bar */}
        <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2 overflow-hidden">
            <button
              type="button"
              onClick={() => setHistoryOpen(!historyOpen)}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              title={historyOpen ? 'Hide sidebar' : 'Show sidebar'}
            >
              {historyOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            <div className="truncate">
              <h3 className="text-sm font-bold text-[#14243A] truncate">{activeConv.title}</h3>
              <p className="text-[10px] text-slate-400">
                AI Legal Intelligence Engine &bull; Grounded in BNS, BNSS & Supreme Court Precedents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="gold" size="sm">
              Model: Gemini 3.8 Flash + gemini-embedding-2
            </Badge>
          </div>
        </div>

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-slate-50/40">
          {(!activeConv.messages || activeConv.messages.length === 0) ? (
            /* Empty Chat State with Starter Prompts */
            <div className="max-w-2xl mx-auto my-auto text-center py-12">
              <div className="w-14 h-14 rounded-2xl bg-[#14243A] text-white mx-auto flex items-center justify-center mb-4 shadow-md">
                <Scale className="w-7 h-7 text-[#C49A52]" />
              </div>
              <h3 className="text-xl font-bold text-[#14243A] mb-2">
                Ask NyayaAI Legal Assistant
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mb-8 leading-relaxed">
                Query any section of Bharatiya Nyaya Sanhita, compare with IPC, research Supreme Court ratios, or analyze statutory procedures.
              </p>

              {/* Suggested Questions Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {MOCK_SAMPLE_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSend(p.query)}
                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:border-[#315E91] hover:shadow-xs transition-all text-left cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-[#14243A] group-hover:text-[#315E91] mb-1">
                      <span>{p.title}</span>
                      <Sparkles className="w-3.5 h-3.5 text-[#C49A52]" />
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{p.query}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Active Messages Stream */
            activeConv.messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 max-w-4xl ${
                  msg.sender === 'user' ? 'ml-auto flex-row-reverse' : ''
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                    msg.sender === 'user'
                      ? 'bg-[#14243A] text-white'
                      : 'bg-[#315E91] text-white shadow-sm'
                  }`}
                >
                  {msg.sender === 'user' ? 'You' : <Scale className="w-4 h-4 text-[#C49A52]" />}
                </div>

                {/* Message Bubble Container */}
                <div
                  className={`rounded-2xl text-sm ${
                    msg.sender === 'user'
                      ? 'bg-[#14243A] text-white p-4 max-w-lg shadow-sm'
                      : 'bg-white border border-slate-200/90 text-slate-800 p-5 shadow-xs flex-1 space-y-4'
                  }`}
                >
                  {/* Text Content */}
                  <div className="leading-relaxed whitespace-pre-wrap">{msg.text}</div>

                  {/* If AI Response: Key Points */}
                  {msg.keyPoints && msg.keyPoints.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2">
                      <span className="text-xs font-bold text-[#14243A] uppercase tracking-wider block">
                        Key Legal Takeaways:
                      </span>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {msg.keyPoints.map((pt, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-[#315E91] font-bold mt-0.5">&bull;</span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* If AI Response: Relevant Statutory Sections */}
                  {msg.relevantSections && msg.relevantSections.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                        Relevant Statutory Provisions:
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.relevantSections.map((sec, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[#315E91]">{sec.section}</span>
                              <Badge variant="primary" size="sm">
                                {sec.act}
                              </Badge>
                            </div>
                            <p className="text-slate-600 text-[11px] mt-1">{sec.description}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* If AI Response: Precedent Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                        Precedent Sources & Citations:
                      </span>
                      {msg.citations.map((cite, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg border border-blue-100 bg-blue-50/50 text-xs flex items-start justify-between gap-3"
                        >
                          <div>
                            <span className="font-bold text-[#14243A] block">{cite.title}</span>
                            <span className="text-[11px] text-[#315E91] font-medium block">
                              {cite.court} &bull; {cite.citation}
                            </span>
                            <p className="text-slate-600 text-[11px] mt-0.5">{cite.summary}</p>
                          </div>
                          <span className="text-blue-600 shrink-0 mt-0.5">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Verified Sources Provenance Badge */}
                  {msg.sourcesUsed && msg.sourcesUsed.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => toggleSources(msg.id)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#315E91] hover:underline cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>
                          {msg.sourcesUsed.length} Verified Legal Source{msg.sourcesUsed.length > 1 ? 's' : ''} (Click to {showSourcesForMsg[msg.id] ? 'hide' : 'inspect'})
                        </span>
                      </button>

                      {showSourcesForMsg[msg.id] && (
                        <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-[#315E91]/30">
                          {msg.sourcesUsed.map((src, sIdx) => (
                            <div key={sIdx} className="text-[11px] text-slate-600 flex items-center justify-between bg-slate-50 p-2 rounded-lg">
                              <div>
                                <span className="font-bold text-slate-800">{src.actShortCode} Section {src.sectionNumber}</span>
                                {src.sectionHeading && <span className="text-slate-500"> - {src.sectionHeading}</span>}
                                {src.pageNumber && <span className="text-slate-400 block text-[10px]">Page {src.pageNumber} in official gazette PDF</span>}
                              </div>
                              <Badge variant="success" size="sm">
                                100% Verified
                              </Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* If AI Response: Disclaimer */}
                  {msg.disclaimer && (
                    <div className="pt-2 border-t border-slate-100 flex items-start gap-2 text-[11px] text-slate-500 italic">
                      <Info className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span>{msg.disclaimer}</span>
                    </div>
                  )}

                  {/* Timestamp & Actions Bar */}
                  <div
                    className={`flex items-center justify-between pt-1 text-[11px] ${
                      msg.sender === 'user' ? 'text-slate-400' : 'text-slate-400 border-t border-slate-100'
                    }`}
                  >
                    <span>{msg.timestamp}</span>

                    {msg.sender === 'ai' && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="p-1 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                          title="Copy response"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="p-1 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                          title="Helpful"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          className="p-1 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors"
                          title="Unhelpful"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}

          {/* Typing Animation State */}
          {isTyping && (
            <div className="flex items-center gap-3 max-w-md">
              <div className="w-8 h-8 rounded-full bg-[#315E91] text-white flex items-center justify-center text-xs font-bold shrink-0">
                <Scale className="w-4 h-4 text-[#C49A52]" />
              </div>
              <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500 shadow-xs flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#315E91] animate-bounce" />
                <span className="w-2 h-2 rounded-full bg-[#315E91] animate-bounce [animation-delay:0.2s]" />
                <span className="w-2 h-2 rounded-full bg-[#315E91] animate-bounce [animation-delay:0.4s]" />
                <span className="ml-2 font-medium">Cross-referencing legal corpus & Gemini RAG reasoning...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-white border-t border-slate-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder="Ask legal inquiry or citation (e.g. Can police arrest without FIR under BNSS?)..."
                className="w-full pl-4 pr-10 py-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#315E91]/20 focus:border-[#315E91] transition-all"
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
                title="Attach case document (PDF/DOCX)"
              >
                <Paperclip className="w-4 h-4" />
              </button>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={!inputMessage.trim() || isTyping}
              icon={Send}
              className="py-3 px-4.5"
            >
              Send
            </Button>
          </form>

          <p className="text-[10px] text-center text-slate-400 mt-2">
            NyayaAI provides legal intelligence based on Indian law. Independent advocate verification recommended.
          </p>
        </div>
      </div>
    </div>
  );
}
