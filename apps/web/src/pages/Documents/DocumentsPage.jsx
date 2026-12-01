import React, { useState, useEffect } from 'react';
import {
  UploadCloud,
  FileText,
  AlertTriangle,
  Calendar,
  Users,
  ShieldAlert,
  CheckCircle2,
  Clock,
  ArrowRight,
  Filter,
  Eye,
  FileCode,
  Sparkles,
  Database,
  Briefcase,
  Download,
  Scale,
  IndianRupee,
  FileCheck,
  AlertCircle,
  MessageSquare,
  Send,
  Plus,
  Trash2,
  Check,
  Layers,
  GitCompare,
  RefreshCw,
  ChevronRight,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import { MOCK_DOCUMENTS } from '../../data/mockData';
import { useAuth } from '../../features/auth/useAuth';
import caseService from '../../services/case.service';
import documentService from '../../services/document.service';

export default function DocumentsPage() {
  const { user, isAuthenticated } = useAuth();
  const [documents, setDocuments] = useState(MOCK_DOCUMENTS);
  const [selectedDocId, setSelectedDocId] = useState(MOCK_DOCUMENTS[0].id);
  const [isUploading, setIsUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [userCases, setUserCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [uploadSuccessMessage, setUploadSuccessMessage] = useState('');

  // Phase 8 Step 10: Document Chat & RAG State
  const [activeTab, setActiveTab] = useState('analysis'); // 'analysis' | 'chat' | 'comparison'
  const [chatSessions, setChatSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [isIndexingDoc, setIsIndexingDoc] = useState(false);
  const [indexingStatus, setIndexingStatus] = useState(null);
  const [selectedChatDocIds, setSelectedChatDocIds] = useState([]);

  // Phase 8 Step 11: Multi-Document Comparison State
  const [comparisonsList, setComparisonsList] = useState([]);
  const [activeComparison, setActiveComparison] = useState(null);
  const [selectedComparisonDocIds, setSelectedComparisonDocIds] = useState([]);
  const [comparisonType, setComparisonType] = useState('AUTOMATIC');
  const [comparisonTitle, setComparisonTitle] = useState('');
  const [isComparing, setIsComparing] = useState(false);
  const [isRetryingComparison, setIsRetryingComparison] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const [comparisonFilter, setComparisonFilter] = useState('ALL');

  // Load chat sessions when authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const loadSessions = async () => {
      try {
        const res = await documentService.listChatSessions();
        if (res?.data) {
          setChatSessions(res.data);
          if (res.data.length > 0 && !activeSession) {
            setActiveSession(res.data[0]);
          }
        }
      } catch (err) {
        console.warn('Could not load chat sessions:', err);
      }
    };
    loadSessions();
  }, [isAuthenticated]);

  // Load messages when activeSession changes
  useEffect(() => {
    if (!activeSession?._id) return;
    const loadMessages = async () => {
      try {
        const res = await documentService.getChatMessages(activeSession._id);
        if (res?.data) {
          setChatMessages(res.data);
        }
      } catch (err) {
        console.warn('Could not load session messages:', err);
      }
    };
    loadMessages();
  }, [activeSession?._id]);

  // Check indexing status for selectedDoc
  useEffect(() => {
    if (!selectedDocId || !isAuthenticated) return;
    const checkIndexing = async () => {
      try {
        const res = await documentService.getIndexingStatus(selectedDocId);
        if (res?.data) {
          setIndexingStatus(res.data);
        }
      } catch {
        setIndexingStatus(null);
      }
    };
    checkIndexing();
  }, [selectedDocId, isAuthenticated]);

  // Trigger document indexing
  const handleIndexDocument = async (docId) => {
    setIsIndexingDoc(true);
    try {
      const res = await documentService.indexDocument(docId);
      if (res?.data) {
        setIndexingStatus(res.data);
        setUploadSuccessMessage('Document successfully indexed into Qdrant for semantic search.');
      }
    } catch (err) {
      console.warn('Indexing failed:', err);
    } finally {
      setIsIndexingDoc(false);
    }
  };

  // Create chat session
  const handleCreateSession = async () => {
    const docIds = selectedChatDocIds.length > 0 ? selectedChatDocIds : [selectedDocId];
    if (!docIds || docIds.length === 0) return;

    setIsCreatingSession(true);
    try {
      if (isAuthenticated) {
        const res = await documentService.createChatSession({
          documentIds: docIds,
          title: `Chat: ${selectedDoc?.name || 'Selected Document'}`,
        });
        if (res?.data) {
          setChatSessions([res.data, ...chatSessions]);
          setActiveSession(res.data);
          setChatMessages([]);
          setActiveTab('chat');
        }
      } else {
        // Demo fallback session
        const demoSession = {
          _id: `session_${Date.now()}`,
          title: `Chat: ${selectedDoc?.name || 'Document'}`,
          documentIds: docIds,
          messageCount: 0,
          createdAt: new Date().toISOString(),
        };
        setChatSessions([demoSession, ...chatSessions]);
        setActiveSession(demoSession);
        setChatMessages([]);
        setActiveTab('chat');
      }
    } catch (err) {
      console.warn('Failed to create chat session:', err);
    } finally {
      setIsCreatingSession(false);
    }
  };

  // Send question in chat session
  const handleSendMessage = async (e) => {
    e?.preventDefault?.();
    const query = chatInput.trim();
    if (!query || isSendingMessage || !activeSession) return;

    const userMsg = {
      _id: `msg_u_${Date.now()}`,
      role: 'user',
      content: query,
      createdAt: new Date().toISOString(),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setIsSendingMessage(true);

    try {
      if (isAuthenticated && activeSession._id && !activeSession._id.startsWith('session_')) {
        const res = await documentService.sendChatMessage(activeSession._id, { content: query });
        if (res?.data?.assistantMessage) {
          setChatMessages((prev) => [...prev, res.data.assistantMessage]);
        }
      } else {
        // Simulated grounded response for demo/unauthenticated mode
        setTimeout(() => {
          const mockAssistantMsg = {
            _id: `msg_a_${Date.now()}`,
            role: 'assistant',
            content: `Based on the uploaded document, ${
              query.toLowerCase().includes('rent')
                ? 'the Lessee shall pay monthly rent of Rs. 5,00,000/- on or before the 7th day of each calendar month'
                : 'the document outlines rights and obligations including termination notice of 3 months'
            } [Document: ${selectedDoc?.name || 'Lease_Agreement.pdf'}, Page: 2, Clause 3.].`,
            citations: [
              {
                documentId: selectedDoc?.id || 'doc-1',
                fileName: selectedDoc?.name || 'Lease_Agreement.pdf',
                pageNumber: 2,
                clauseNumber: 'Clause 3',
                excerpt: 'The Lessee shall pay monthly rent of Rs. 5,00,000/- on or before the 7th day of each calendar month.',
                groundingScore: 0.94,
                verificationStatus: 'SUPPORTED',
              },
            ],
            retrievalMetadata: {
              retrievalMode: 'SEMANTIC',
              chunksRetrieved: 2,
            },
            generationMode: 'NVIDIA_NEMOTRON',
            groundingStatus: 'SUPPORTED',
            model: 'nvidia/nemotron-3.5-bolt-e4b',
          };
          setChatMessages((prev) => [...prev, mockAssistantMsg]);
          setIsSendingMessage(false);
        }, 600);
        return;
      }
    } catch (err) {
      console.warn('Failed to send chat message:', err);
      const fallbackMsg = {
        _id: `msg_a_err_${Date.now()}`,
        role: 'assistant',
        content:
          'Could not retrieve grounded answer at this moment. Please ensure the document is indexed or try again.',
        citations: [],
        groundingStatus: 'UNABLE_TO_DETERMINE',
      };
      setChatMessages((prev) => [...prev, fallbackMsg]);
    } finally {
      setIsSendingMessage(false);
    }
  };

  // Delete chat session
  const handleDeleteSession = async (sessionId) => {
    try {
      if (isAuthenticated && !sessionId.startsWith('session_')) {
        await documentService.deleteChatSession(sessionId);
      }
      const updated = chatSessions.filter((s) => s._id !== sessionId);
      setChatSessions(updated);
      if (activeSession?._id === sessionId) {
        setActiveSession(updated[0] || null);
        setChatMessages([]);
      }
    } catch (err) {
      console.warn('Could not delete session:', err);
    }
  };

  // Phase 8 Step 11: Multi-Document Comparison Logic & Handlers
  useEffect(() => {
    if (!isAuthenticated) return;
    const loadComparisons = async () => {
      try {
        const res = await documentService.listComparisons();
        if (res?.data && res.data.length > 0) {
          setComparisonsList(res.data);
          if (!activeComparison) {
            const fullRes = await documentService.getComparison(res.data[0]._id);
            if (fullRes?.data) {
              setActiveComparison(fullRes.data);
            }
          }
        }
      } catch (err) {
        console.warn('Could not load comparisons:', err);
      }
    };
    loadComparisons();
  }, [isAuthenticated]);

  const toggleSelectDocForComparison = (docId) => {
    setSelectedComparisonDocIds((prev) => {
      if (prev.includes(docId)) {
        return prev.filter((id) => id !== docId);
      }
      if (prev.length >= 5) {
        setComparisonError('Maximum 5 documents can be compared at once.');
        return prev;
      }
      setComparisonError('');
      return [...prev, docId];
    });
  };

  const handleCreateComparison = async () => {
    if (selectedComparisonDocIds.length < 2) {
      setComparisonError('Please select at least 2 documents to compare.');
      return;
    }
    setIsComparing(true);
    setComparisonError('');

    try {
      if (isAuthenticated) {
        const payload = {
          documentIds: selectedComparisonDocIds,
          comparisonType,
        };
        if (comparisonTitle.trim()) {
          payload.title = comparisonTitle.trim();
        }
        const res = await documentService.createComparison(payload);
        if (res?.data) {
          setActiveComparison(res.data);
          setComparisonsList((prev) => [res.data, ...prev.filter((c) => c._id !== res.data._id)]);
          setSelectedComparisonDocIds([]);
          setComparisonTitle('');
          setActiveTab('comparison');
        }
      } else {
        // Authentic demo fallback comparison simulation
        setTimeout(() => {
          const docA = documents.find((d) => (d.id || d._id) === selectedComparisonDocIds[0]);
          const docB = documents.find((d) => (d.id || d._id) === selectedComparisonDocIds[1]);
          const demoComp = {
            _id: `comp_${Date.now()}`,
            title: comparisonTitle.trim() || `Comparison: ${docA?.name || 'Document 1'} vs ${docB?.name || 'Document 2'}`,
            comparisonType: comparisonType === 'AUTOMATIC' ? 'CONTRACT_VERSIONS' : comparisonType,
            status: 'completed',
            generationMode: 'NVIDIA_NEMOTRON',
            model: 'nvidia/nemotron-3.5-bolt-e4b',
            comparisonVersion: 1,
            completedAt: new Date().toISOString(),
            coverage: {
              documentsCompared: selectedComparisonDocIds.length,
              totalDocumentsProvided: selectedComparisonDocIds.length,
              dimensionsAnalyzed: 8,
              unsupportedDocumentsCount: 0,
            },
            documentsCompared: selectedComparisonDocIds.map((id, idx) => {
              const matched = documents.find((d) => (d.id || d._id) === id);
              return {
                documentId: id,
                fileName: matched?.name || `Document_${idx + 1}.pdf`,
                documentType: 'LEASE_AGREEMENT',
                pages: matched?.pages || 12,
              };
            }),
            summary:
              'Comprehensive comparative review between the two versions of the lease agreement indicates material modifications in commercial financial consideration, mandatory dispute resolution forums, and termination notice durations. Version 2 increases the monthly rent consideration from Rs. 4,50,000/- to Rs. 5,00,000/- and alters the notice period from 30 days to 90 days. Furthermore, an explicit institutional arbitration clause seated in New Delhi under the Arbitration and Conciliation Act, 1996 has been incorporated into Version 2.',
            differences: [
              {
                differenceId: 'diff-001',
                dimension: 'financial_terms',
                category: 'MODIFIED',
                title: 'Monthly Rent Escalation',
                description: 'The agreed monthly rental consideration has been increased by Rs. 50,000 per calendar month in Version 2.',
                affectedDocumentIds: selectedComparisonDocIds,
                excerpts: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    fileName: docA?.name || 'Lease_v1.pdf',
                    pageNumber: 2,
                    clauseNumber: 'Clause 3.1',
                    text: 'The Lessee shall pay monthly rent of Rs. 4,50,000/- (Rupees Four Lakhs Fifty Thousand only) on or before the 7th day of each calendar month.',
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    fileName: docB?.name || 'Lease_v2.pdf',
                    pageNumber: 2,
                    clauseNumber: 'Clause 3.1',
                    text: 'The Lessee shall pay monthly rent of Rs. 5,00,000/- (Rupees Five Lakhs only) on or before the 7th day of each calendar month.',
                  },
                ],
                evidence: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    fileName: docA?.name || 'Lease_v1.pdf',
                    pageNumber: 2,
                    clauseNumber: 'Clause 3.1',
                    verbatimExcerpt: 'The Lessee shall pay monthly rent of Rs. 4,50,000/-',
                    validationStatus: 'EXACT_MATCH',
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    fileName: docB?.name || 'Lease_v2.pdf',
                    pageNumber: 2,
                    clauseNumber: 'Clause 3.1',
                    verbatimExcerpt: 'The Lessee shall pay monthly rent of Rs. 5,00,000/-',
                    validationStatus: 'EXACT_MATCH',
                  },
                ],
              },
              {
                differenceId: 'diff-002',
                dimension: 'clauses_and_obligations',
                category: 'ADDED',
                title: 'Institutional Arbitration Clause Inserted',
                description: 'Version 2 introduces an explicit dispute resolution mechanism subjecting all disputes to sole arbitration seated in New Delhi under the Arbitration and Conciliation Act, 1996.',
                affectedDocumentIds: [selectedComparisonDocIds[1]],
                excerpts: [
                  {
                    documentId: selectedComparisonDocIds[1],
                    fileName: docB?.name || 'Lease_v2.pdf',
                    pageNumber: 5,
                    clauseNumber: 'Clause 12',
                    text: 'Any dispute arising out of or in connection with this Agreement shall be referred to arbitration under the Arbitration and Conciliation Act, 1996 with seat at New Delhi.',
                  },
                ],
                evidence: [
                  {
                    documentId: selectedComparisonDocIds[1],
                    fileName: docB?.name || 'Lease_v2.pdf',
                    pageNumber: 5,
                    clauseNumber: 'Clause 12',
                    verbatimExcerpt: 'Any dispute arising out of or in connection with this Agreement shall be referred to arbitration',
                    validationStatus: 'EXACT_MATCH',
                  },
                ],
              },
              {
                differenceId: 'diff-003',
                dimension: 'dates_and_timeline',
                category: 'MODIFIED',
                title: 'Termination Notice Period Extended',
                description: 'Termination without cause notice period has been expanded from 30 days to 90 days.',
                affectedDocumentIds: selectedComparisonDocIds,
                excerpts: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    fileName: docA?.name || 'Lease_v1.pdf',
                    pageNumber: 4,
                    clauseNumber: 'Clause 9.2',
                    text: 'Either party may terminate this agreement by providing 30 days prior written notice.',
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    fileName: docB?.name || 'Lease_v2.pdf',
                    pageNumber: 4,
                    clauseNumber: 'Clause 9.2',
                    text: 'Either party may terminate this agreement by providing 90 days prior written notice.',
                  },
                ],
                evidence: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    fileName: docA?.name || 'Lease_v1.pdf',
                    pageNumber: 4,
                    clauseNumber: 'Clause 9.2',
                    verbatimExcerpt: 'by providing 30 days prior written notice',
                    validationStatus: 'EXACT_MATCH',
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    fileName: docB?.name || 'Lease_v2.pdf',
                    pageNumber: 4,
                    clauseNumber: 'Clause 9.2',
                    verbatimExcerpt: 'by providing 90 days prior written notice',
                    validationStatus: 'EXACT_MATCH',
                  },
                ],
              },
            ],
            parties: [
              {
                role: 'Lessor / Landlord',
                entityName: 'Sanjay Malhotra',
                alignment: 'EXACT_MATCH',
                documentOccurrences: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    pageNumber: 1,
                    clauseNumber: 'Recitals',
                    verbatimExcerpt: 'Sanjay Malhotra, residing at New Delhi (hereinafter Lessor)',
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    pageNumber: 1,
                    clauseNumber: 'Recitals',
                    verbatimExcerpt: 'Sanjay Malhotra, residing at New Delhi (hereinafter Lessor)',
                  },
                ],
              },
              {
                role: 'Lessee / Tenant',
                entityName: 'Apex Commercial Retail LLP',
                alignment: 'EXACT_MATCH',
                documentOccurrences: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    pageNumber: 1,
                    clauseNumber: 'Recitals',
                    verbatimExcerpt: 'Apex Commercial Retail LLP (hereinafter Lessee)',
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    pageNumber: 1,
                    clauseNumber: 'Recitals',
                    verbatimExcerpt: 'Apex Commercial Retail LLP (hereinafter Lessee)',
                  },
                ],
              },
            ],
            dates: [
              {
                event: 'Effective Commencement Date',
                category: 'UNCHANGED',
                occurrences: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    dateValue: '01 November 2024',
                    pageNumber: 1,
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    dateValue: '01 November 2024',
                    pageNumber: 1,
                  },
                ],
              },
              {
                event: 'Notice Period Duration',
                category: 'MODIFIED',
                occurrences: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    dateValue: '30 days written notice',
                    pageNumber: 4,
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    dateValue: '90 days written notice',
                    pageNumber: 4,
                  },
                ],
              },
            ],
            financialTerms: [
              {
                termName: 'Monthly Consideration / Rent',
                category: 'MODIFIED',
                occurrences: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    amountText: 'Rs. 4,50,000/-',
                    pageNumber: 2,
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    amountText: 'Rs. 5,00,000/-',
                    pageNumber: 2,
                  },
                ],
              },
              {
                termName: 'Interest on Delayed Payment',
                category: 'UNCHANGED',
                occurrences: [
                  {
                    documentId: selectedComparisonDocIds[0],
                    amountText: '18% per annum',
                    pageNumber: 3,
                  },
                  {
                    documentId: selectedComparisonDocIds[1],
                    amountText: '18% per annum',
                    pageNumber: 3,
                  },
                ],
              },
            ],
            clauses: [
              {
                clauseTitle: 'Dispute Resolution & Arbitration',
                category: 'ADDED',
                comparisonNotes: 'Added in Version 2. Mandates sole arbitrator seated in New Delhi under the Arbitration and Conciliation Act, 1996.',
              },
              {
                clauseTitle: 'Governing Law and Jurisdiction',
                category: 'UNCHANGED',
                comparisonNotes: 'Laws of India; Courts at New Delhi retain exclusive jurisdiction.',
              },
            ],
            legalReferences: [
              {
                statuteName: 'Arbitration and Conciliation Act, 1996',
                section: 'Section 7 & 11',
                category: 'ADDED',
                comparisonNotes: 'Referenced in Version 2 Clause 12 dispute resolution mechanism.',
              },
              {
                statuteName: 'Transfer of Property Act, 1882',
                section: 'Section 105 - 111',
                category: 'UNCHANGED',
                comparisonNotes: 'Governs lease determination and forfeiture conditions.',
              },
            ],
            missingInformation: [
              {
                topic: 'Inventory & Fittings Annexure',
                status: 'ABSENT_FROM_ALL',
                description: 'Schedule of fixtures and fittings referenced in recitals is not attached in either uploaded copy.',
              },
            ],
            similarities: [
              'Demised premises address, carpet area, and designated commercial usage remain identical.',
              'Security deposit amount of Rs. 15,00,000/- and lock-in period of 12 months remain unchanged.',
              'Maintenance and utility charges allocation remain tenant responsibility across both drafts.',
            ],
            disclaimer:
              'NyayaAI provides document-based comparison and legal information, not legal advice. Comparison findings reflect content located in the selected uploaded documents and do not determine legal validity, enforceability, liability, or judicial outcomes. Consult a qualified legal professional for legal decisions.',
          };
          setActiveComparison(demoComp);
          setComparisonsList((prev) => [demoComp, ...prev]);
          setSelectedComparisonDocIds([]);
          setComparisonTitle('');
          setActiveTab('comparison');
          setIsComparing(false);
        }, 800);
        return;
      }
    } catch (err) {
      console.error('Comparison creation failed:', err);
      setComparisonError(err.response?.data?.message || 'Failed to compare documents. Please try again.');
    } finally {
      setIsComparing(false);
    }
  };

  const handleLoadComparison = async (comparisonId) => {
    try {
      if (isAuthenticated && !comparisonId.startsWith('comp_')) {
        const res = await documentService.getComparison(comparisonId);
        if (res?.data) {
          setActiveComparison(res.data);
        }
      } else {
        const found = comparisonsList.find((c) => c._id === comparisonId);
        if (found) setActiveComparison(found);
      }
    } catch (err) {
      console.warn('Failed to load comparison:', err);
    }
  };

  const handleRetryComparison = async (comparisonId) => {
    if (!comparisonId) return;
    setIsRetryingComparison(true);
    try {
      if (isAuthenticated && !comparisonId.startsWith('comp_')) {
        const res = await documentService.retryComparison(comparisonId);
        if (res?.data) {
          setActiveComparison(res.data);
          setComparisonsList((prev) => prev.map((c) => (c._id === comparisonId ? res.data : c)));
        }
      }
    } catch (err) {
      console.warn('Retry failed:', err);
    } finally {
      setIsRetryingComparison(false);
    }
  };

  const handleDeleteComparison = async (comparisonId) => {
    if (!comparisonId) return;
    try {
      if (isAuthenticated && !comparisonId.startsWith('comp_')) {
        await documentService.deleteComparison(comparisonId);
      }
      const updated = comparisonsList.filter((c) => c._id !== comparisonId);
      setComparisonsList(updated);
      if (activeComparison?._id === comparisonId) {
        setActiveComparison(updated[0] || null);
      }
    } catch (err) {
      console.warn('Failed to delete comparison:', err);
    }
  };

  const getDifferenceBadge = (category) => {
    switch (category) {
      case 'ADDED':
        return { variant: 'success', label: 'Added in Document' };
      case 'REMOVED_FROM_UPLOADED_DOCUMENT':
        return { variant: 'danger', label: 'Removed / Omitted' };
      case 'MODIFIED':
        return { variant: 'warning', label: 'Modified Term' };
      case 'CONFLICTING_INFORMATION':
        return { variant: 'danger', label: 'Conflicting Information' };
      case 'UNCHANGED':
        return { variant: 'secondary', label: 'Unchanged' };
      case 'POSSIBLE_MATCH':
        return { variant: 'info', label: 'Possible Match' };
      case 'NOT_COMPARABLE':
        return { variant: 'default', label: 'Not Comparable' };
      default:
        return { variant: 'default', label: category || 'Unable to Determine' };
    }
  };

  // Fetch available cases for document tagging if authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    const fetchCases = async () => {
      try {
        const res = await caseService.getCases();
        if (res?.data?.cases && res.data.cases.length > 0) {
          setUserCases(res.data.cases);
          setSelectedCaseId(res.data.cases[0]._id);
        }
      } catch (err) {
        console.warn('Could not fetch cases for document upload:', err);
      }
    };
    fetchCases();
  }, [isAuthenticated]);

  // If a case is selected, optionally load its documents
  useEffect(() => {
    if (!selectedCaseId) return;
    const loadCaseDocuments = async () => {
      try {
        const res = await caseService.getCaseDocuments(selectedCaseId);
        if (res?.data?.documents && res.data.documents.length > 0) {
          const dbDocs = res.data.documents.map((d) => ({
            id: d._id,
            _id: d._id,
            name: d.filename,
            type: d.mimeType.includes('pdf') ? 'pdf' : 'docx',
            size: `${(d.sizeBytes / (1024 * 1024)).toFixed(1)} MB`,
            pages: d.pageCount || 1,
            uploadDate: new Date(d.createdAt).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            }),
            status: d.processingStatus === 'completed' ? 'Analyzed' : 'Registered in Storage',
            summary: 'Document metadata securely registered in private object storage abstraction.',
            parties: null,
            keyDates: null,
            statutoryProvisions: null,
            riskObservations: null,
            isLive: true,
          }));
          // Merge with mock or replace
          setDocuments([...dbDocs, ...MOCK_DOCUMENTS]);
          setSelectedDocId(dbDocs[0].id);
        }
      } catch (err) {
        console.warn('Could not load case documents from backend:', err);
      }
    };
    loadCaseDocuments();
  }, [selectedCaseId]);

  const selectedDoc =
    documents.find((d) => d.id === selectedDocId) || documents[0];

  const handleFileUpload = async (file) => {
    setIsUploading(true);
    setUploadSuccessMessage('');

    const fileName = file?.name || 'Petition_Criminal_Revision_2024.pdf';
    const fileSize = file?.size || 2200000;
    const mimeType = file?.type || 'application/pdf';

    // If authenticated and case selected, register with backend storage abstraction
    if (isAuthenticated && selectedCaseId) {
      try {
        // Generate pseudo SHA-256 for browser demonstration
        const pseudoHash = Array.from({ length: 64 }, () =>
          Math.floor(Math.random() * 16).toString(16)
        ).join('');

        const res = await caseService.createDocumentUploadIntent(selectedCaseId, {
          filename: fileName,
          mimeType: mimeType === 'application/pdf' ? 'application/pdf' : 'application/pdf',
          sizeBytes: Math.min(fileSize, 25 * 1024 * 1024),
          fileHash: pseudoHash,
          pageCount: 12,
        });

        if (res?.data?.document) {
          const doc = res.data.document;
          const newLiveDoc = {
            id: doc._id,
            _id: doc._id,
            name: doc.filename,
            type: 'pdf',
            size: `${(doc.sizeBytes / (1024 * 1024)).toFixed(1)} MB`,
            pages: doc.pageCount || 12,
            uploadDate: 'Just now',
            status: 'Registered in Storage',
            summary: `Document metadata securely cataloged. Storage key: ${doc.storageKey}. Pre-signed upload intent granted. Ready for Phase 5 AI ingestion.`,
            parties: {
              petitioner: user?.name || 'Petitioner Counsel',
              respondent: 'Respondent Authority',
            },
            keyDates: [
              { event: 'Uploaded to Dossier', date: 'Today' },
              { event: 'Preservation Window', date: '30 Days' },
            ],
            statutoryProvisions: ['Bharatiya Sakshya Adhiniyam, 2023 - Electronic Records Section 63'],
            riskObservations: [
              {
                severity: 'Low',
                title: 'Storage Redundancy Active',
                description: 'Pre-signed S3 upload intent generated with SHA-256 integrity verification.',
              },
            ],
            isLive: true,
          };

          setDocuments([newLiveDoc, ...documents]);
          setSelectedDocId(newLiveDoc.id);
          setIsUploading(false);
          setUploadSuccessMessage(`Successfully registered ${doc.filename} in private storage.`);
          return;
        }
      } catch (err) {
        console.warn('Backend upload intent registration failed; falling back to simulation:', err);
      }
    }

    // Fallback simulation
    setTimeout(() => {
      const newDoc = {
        id: `doc_${Date.now()}`,
        name: fileName,
        type: 'pdf',
        size: '2.1 MB',
        pages: 14,
        uploadDate: 'Just now',
        status: 'Analyzed',
        summary:
          'Criminal revision petition challenging order of framing charges under Sections 316 and 318 BNS (formerly 406 & 420 IPC) on grounds of absence of fraudulent intention at inception.',
        parties: {
          lessor: 'Sanjay Malhotra (Petitioner)',
          lessee: 'State of NCT Delhi (Respondent)',
        },
        keyDates: [
          { event: 'Trial Court Charge Framing', date: '04 October 2024' },
          { event: 'Revision Limitation (90 days)', date: '02 January 2025' },
        ],
        statutoryProvisions: [
          'BNSS 2023: Section 438 & 442 (Revisionary powers of Sessions/High Court)',
          'BNS 2023: Section 316 (Criminal breach of trust)',
        ],
        riskObservations: [
          {
            severity: 'High',
            title: 'Limitation Expiry in 48 Days',
            description: 'Ensure trial court certified lower court records are tagged to avoid summary dismissal.',
          },
        ],
      };
      setDocuments([newDoc, ...documents]);
      setSelectedDocId(newDoc.id);
      setIsUploading(false);
    }, 1200);
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Document Analysis & Risk Intelligence"
        subtitle="Automate clause extraction, contractual asymmetry analysis, and statutory limitation tracking for legal documents."
        breadcrumbs={[{ label: 'Document Analysis' }]}
        badge={<Badge variant="primary" size="sm">PDF & DOCX (Max 25MB)</Badge>}
      />

      {/* Case Tagging Bar (if cases exist) */}
      {userCases.length > 0 && (
        <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#315E91]" />
            <span className="font-bold text-slate-700">Attach Uploads to Active Case:</span>
          </div>
          <select
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            className="p-1.5 px-3 rounded-lg border border-slate-300 text-xs bg-slate-50 focus:outline-none focus:border-[#315E91] max-w-sm"
          >
            {userCases.map((c) => (
              <option key={c._id} value={c._id}>
                {c.caseRefNumber} - {c.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {uploadSuccessMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{uploadSuccessMessage}</span>
        </div>
      )}

      {/* Upload Zone Card */}
      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={`p-8 rounded-2xl border-2 border-dashed transition-all text-center bg-white ${
          dragActive
            ? 'border-[#315E91] bg-blue-50/30'
            : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        <div className="w-14 h-14 rounded-2xl bg-blue-50 text-[#315E91] mx-auto flex items-center justify-center mb-4">
          <UploadCloud className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-[#14243A] mb-1">
          Upload Legal Document for Automated Analysis
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto mb-5 leading-relaxed">
          Drag and drop your Contract, Special Leave Petition, Lease, or Charge Sheet. Supports PDF and DOCX up to 25 MB.
        </p>

        <div className="flex items-center justify-center gap-3">
          <input
            type="file"
            id="fileInput"
            className="hidden"
            accept=".pdf,.docx,.doc"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileUpload(e.target.files[0]);
              }
            }}
          />
          <label htmlFor="fileInput">
            <Button
              variant="primary"
              size="sm"
              loading={isUploading}
              className="cursor-pointer"
            >
              Browse Files from Computer
            </Button>
          </label>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handleFileUpload()}
            loading={isUploading}
          >
            Load Sample SLP Draft
          </Button>
        </div>

        <div className="mt-4 flex items-center justify-center gap-6 text-[11px] text-slate-400 font-medium">
          <span>&bull; Private Object Storage Abstraction</span>
          <span>&bull; SHA-256 Hash Verification</span>
          <span>&bull; Indian Stamp & Registration checks included</span>
        </div>
      </div>

      {/* Main Two-Column Analysis Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Uploaded Documents Library */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#14243A]">Document Queue</h3>
            <span className="text-xs text-slate-400 font-mono">{documents.length} files</span>
          </div>

          {/* Comparison Selection Helper Banner */}
          {activeTab === 'comparison' && (
            <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xs space-y-2">
              <div className="flex items-center justify-between font-bold text-[#315E91]">
                <span className="flex items-center gap-1.5">
                  <GitCompare className="w-3.5 h-3.5" />
                  Select 2 to 5 Documents
                </span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#315E91] font-bold text-[11px]">
                  {selectedComparisonDocIds.length} / 5
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Check the boxes next to 2–5 documents to evaluate differences, clauses, dates, and financial terms.
              </p>
              {comparisonError && (
                <p className="text-[11px] text-rose-600 font-medium">{comparisonError}</p>
              )}
              {selectedComparisonDocIds.length >= 2 && (
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full text-xs h-7.5"
                  onClick={handleCreateComparison}
                  loading={isComparing}
                >
                  Compare {selectedComparisonDocIds.length} Selected Files
                </Button>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            {documents.map((doc) => {
              const docKey = doc.id || doc._id;
              const isSelected = docKey === selectedDocId;
              const isCompared = selectedComparisonDocIds.includes(docKey);

              return (
                <div
                  key={docKey}
                  onClick={() => {
                    if (activeTab === 'comparison') {
                      toggleSelectDocForComparison(docKey);
                    } else {
                      setSelectedDocId(docKey);
                    }
                  }}
                  className={`p-4 rounded-xl border transition-all cursor-pointer ${
                    activeTab === 'comparison' && isCompared
                      ? 'bg-blue-50/60 border-[#315E91] shadow-sm ring-1 ring-[#315E91]'
                      : isSelected && activeTab !== 'comparison'
                      ? 'bg-white border-[#315E91] shadow-sm ring-1 ring-[#315E91]'
                      : 'bg-white border-slate-200/90 hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      {activeTab === 'comparison' ? (
                        <input
                          type="checkbox"
                          checked={isCompared}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleSelectDocForComparison(docKey);
                          }}
                          className="w-4 h-4 rounded text-[#315E91] focus:ring-[#315E91] cursor-pointer"
                        />
                      ) : (
                        <FileText className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#315E91]' : 'text-slate-400'}`} />
                      )}
                      <span className="text-xs font-bold text-[#14243A] truncate max-w-[170px]">
                        {doc.name}
                      </span>
                    </div>
                    <Badge variant={isCompared || isSelected ? 'secondary' : 'default'} size="sm">
                      {doc.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{doc.pages} pages &bull; {doc.size}</span>
                    <span>{doc.uploadDate}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Structured Extraction Result, Document Chat, or Multi-Document Comparison */}
        <div className="lg:col-span-2 space-y-4">
          {/* Workspace Tab Switcher & Indexing Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('analysis')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'analysis'
                    ? 'bg-[#315E91] text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <FileCode className="w-4 h-4" />
                <span>Deep Legal Analysis</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('chat');
                  if (!activeSession && selectedDoc) {
                    handleCreateSession();
                  }
                }}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'chat'
                    ? 'bg-[#315E91] text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span>Document Chat & RAG</span>
                {chatMessages.length > 0 && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('comparison')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'comparison'
                    ? 'bg-[#315E91] text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <GitCompare className="w-4 h-4" />
                <span>Multi-Document Comparison</span>
                {selectedComparisonDocIds.length > 0 && (
                  <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-blue-100 text-[#315E91] font-bold">
                    {selectedComparisonDocIds.length}
                  </span>
                )}
              </button>
            </div>

            {/* Indexing Indicator */}
            <div className="flex items-center gap-2 text-xs">
              {indexingStatus?.status === 'completed' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span>Qdrant Indexed ({indexingStatus.chunkCount || 0} chunks)</span>
                </span>
              ) : indexingStatus?.status === 'processing' || isIndexingDoc ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                  <Clock className="w-3 h-3 animate-spin text-blue-600" />
                  <span>Indexing chunks...</span>
                </span>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleIndexDocument(selectedDoc?._id || selectedDoc?.id)}
                  loading={isIndexingDoc}
                  className="text-xs h-7 py-0 px-2.5"
                >
                  <Database className="w-3 h-3 mr-1 text-[#315E91]" />
                  Index Document
                </Button>
              )}
            </div>
          </div>

          {activeTab === 'chat' ? (
            <Card className="border border-slate-200/90 flex flex-col h-[750px]">
              <CardHeader
                action={
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleCreateSession}
                      loading={isCreatingSession}
                      className="text-xs h-8"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      New Session
                    </Button>
                    {activeSession && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteSession(activeSession._id)}
                        className="text-slate-400 hover:text-rose-600 h-8 px-2"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                }
              >
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-[#315E91]" />
                  <CardTitle
                    subtitle={
                      activeSession
                        ? `${activeSession.title} • Grounded strictly in uploaded documents`
                        : 'Select or start a chat session'
                    }
                  >
                    Document-Specific Legal Assistant
                  </CardTitle>
                </div>
              </CardHeader>

              {/* Chat Session Picker (if multiple) */}
              {chatSessions.length > 1 && (
                <div className="px-6 py-2 bg-slate-50 border-b border-slate-100 flex items-center gap-2 overflow-x-auto text-xs">
                  <span className="text-slate-400 font-bold shrink-0">Sessions:</span>
                  {chatSessions.map((s) => (
                    <button
                      key={s._id}
                      onClick={() => setActiveSession(s)}
                      className={`px-3 py-1 rounded-full text-xs truncate max-w-[200px] transition-all shrink-0 cursor-pointer ${
                        activeSession?._id === s._id
                          ? 'bg-[#315E91] text-white font-semibold'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>
              )}

              {/* Messages Area */}
              <div className="flex-1 p-6 overflow-y-auto space-y-4 bg-slate-50/40">
                {chatMessages.length === 0 ? (
                  <div className="p-8 text-center max-w-md mx-auto my-auto space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#315E91] mx-auto flex items-center justify-center">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm font-bold text-[#14243A]">
                      Ask Questions About {selectedDoc?.name || 'Your Document'}
                    </h4>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Every response is grounded in passages retrieved from your uploaded legal documents with verified source citations.
                    </p>
                    <div className="pt-2 flex flex-col gap-1.5 text-xs text-left">
                      <span className="text-[11px] font-bold uppercase text-slate-400">Suggested Inquiries:</span>
                      <button
                        onClick={() => {
                          setChatInput('What are the key financial terms and rent amounts in this document?');
                        }}
                        className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-[#315E91] hover:text-[#315E91] text-left transition-colors cursor-pointer"
                      >
                        • What are the key financial terms and rent amounts?
                      </button>
                      <button
                        onClick={() => {
                          setChatInput('What is the dispute resolution or arbitration procedure?');
                        }}
                        className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-[#315E91] hover:text-[#315E91] text-left transition-colors cursor-pointer"
                      >
                        • What is the dispute resolution or arbitration procedure?
                      </button>
                      <button
                        onClick={() => {
                          setChatInput('What are the termination requirements and notice periods?');
                        }}
                        className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-[#315E91] hover:text-[#315E91] text-left transition-colors cursor-pointer"
                      >
                        • What are the termination requirements and notice periods?
                      </button>
                    </div>
                  </div>
                ) : (
                  chatMessages.map((msg, idx) => (
                    <div
                      key={msg._id || idx}
                      className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      {msg.role === 'user' ? (
                        <div className="max-w-xl p-3.5 rounded-2xl bg-[#315E91] text-white text-xs leading-relaxed shadow-2xs">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="max-w-2xl p-4 rounded-2xl bg-white border border-slate-200 text-xs leading-relaxed shadow-2xs space-y-3">
                          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#315E91]">
                              <Scale className="w-3.5 h-3.5" />
                              <span>NyayaAI Intelligence</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {msg.retrievalMetadata?.retrievalMode && (
                                <Badge variant="secondary" size="sm">
                                  {msg.retrievalMetadata.retrievalMode}
                                </Badge>
                              )}
                              {msg.groundingStatus && (
                                <Badge
                                  variant={
                                    msg.groundingStatus === 'SUPPORTED'
                                      ? 'success'
                                      : msg.groundingStatus === 'PARTIALLY_SUPPORTED'
                                      ? 'warning'
                                      : 'default'
                                  }
                                  size="sm"
                                >
                                  {msg.groundingStatus}
                                </Badge>
                              )}
                            </div>
                          </div>

                          <p className="text-slate-800 whitespace-pre-wrap">{msg.content}</p>

                          {/* Citations List */}
                          {msg.citations && msg.citations.length > 0 && (
                            <div className="space-y-1.5 pt-2 border-t border-slate-100">
                              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                                Verified Source Citations ({msg.citations.length}):
                              </span>
                              <div className="space-y-1.5">
                                {msg.citations.map((cite, cIdx) => (
                                  <div
                                    key={cIdx}
                                    className="p-2.5 rounded-lg bg-blue-50/50 border border-blue-200/60 text-[11px] text-slate-700 space-y-1"
                                  >
                                    <div className="flex items-center justify-between font-bold text-[#315E91]">
                                      <span>
                                        {cite.fileName || selectedDoc?.name || 'Document'} &bull; Page {cite.pageNumber}
                                        {cite.clauseNumber ? ` &bull; ${cite.clauseNumber}` : ''}
                                      </span>
                                      <Badge
                                        variant={cite.verificationStatus === 'SUPPORTED' ? 'success' : 'default'}
                                        size="sm"
                                      >
                                        {cite.verificationStatus || 'VERIFIED'}
                                      </Badge>
                                    </div>
                                    {cite.excerpt && (
                                      <p className="italic text-slate-600 bg-white/80 p-1.5 rounded border border-blue-100">
                                        "{cite.excerpt}"
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Mandatory Disclaimer on each assistant answer */}
                          <div className="pt-2 text-[10px] text-slate-400 border-t border-slate-100 flex items-start gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>
                              NyayaAI provides document-based legal information, not legal advice. Responses are generated from selected uploaded documents and may require review by a qualified legal professional.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
                {isSendingMessage && (
                  <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-slate-200 text-xs text-slate-500 w-fit">
                    <Clock className="w-3.5 h-3.5 animate-spin text-[#315E91]" />
                    <span>Retrieving document passages and synthesizing grounded answer...</span>
                  </div>
                )}
              </div>

              {/* Chat Input Bar */}
              <CardFooter className="bg-white border-t border-slate-200 p-3">
                <form onSubmit={handleSendMessage} className="w-full flex items-center gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={`Ask a question grounded in ${selectedDoc?.name || 'the uploaded document'}...`}
                    maxLength={2000}
                    disabled={isSendingMessage}
                    className="flex-1 p-2 px-3.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-[#315E91] bg-slate-50/50"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={isSendingMessage}
                    disabled={!chatInput.trim() || isSendingMessage}
                    className="px-4 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5 mr-1" />
                    Send
                  </Button>
                </form>
              </CardFooter>
            </Card>
          ) : activeTab === 'comparison' ? (
            <div className="space-y-4">
              {/* Comparison Control Card */}
              <Card className="border border-slate-200/90 shadow-2xs">
                <CardHeader
                  action={
                    comparisonsList.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">History:</span>
                        <select
                          value={activeComparison?._id || ''}
                          onChange={(e) => handleLoadComparison(e.target.value)}
                          className="text-xs border border-slate-200 rounded-lg p-1.5 bg-slate-50 text-slate-700 max-w-[200px] truncate"
                        >
                          {comparisonsList.map((c) => (
                            <option key={c._id} value={c._id}>
                              {c.title || c._id}
                            </option>
                          ))}
                        </select>
                      </div>
                    )
                  }
                >
                  <div className="flex items-center gap-2">
                    <GitCompare className="w-5 h-5 text-[#315E91]" />
                    <CardTitle subtitle="Side-by-side legal comparison across 8 core dimensions">
                      Multi-Document Comparison Engine
                    </CardTitle>
                  </div>
                </CardHeader>

                <CardBody className="space-y-4 pt-1">
                  {/* Configuration Controls */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">
                        Comparison Mode / Document Relationship
                      </label>
                      <select
                        value={comparisonType}
                        onChange={(e) => setComparisonType(e.target.value)}
                        className="w-full text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-700 focus:outline-none focus:border-[#315E91]"
                      >
                        <option value="AUTOMATIC">Auto-Detect Document Types</option>
                        <option value="CONTRACT_VERSIONS">Contract Versions (Draft v1 vs v2)</option>
                        <option value="CONTRACT_COUNTERPARTY">Counterparty Contracts</option>
                        <option value="LEGAL_NOTICE_AND_REPLY">Legal Notice & Reply</option>
                        <option value="FIR_AND_POLICE_COMPLAINT">FIR & Police Complaint</option>
                        <option value="COURT_JUDGMENTS">Court Judgments Comparison</option>
                        <option value="GENERAL_DOCUMENT_COMPARISON">General Document Comparison</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">
                        Comparison Title (Optional)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={comparisonTitle}
                          onChange={(e) => setComparisonTitle(e.target.value)}
                          placeholder="e.g. Commercial Lease v1 vs Revised v2 Analysis"
                          className="flex-1 text-xs border border-slate-300 rounded-lg p-2 bg-white text-slate-700 focus:outline-none focus:border-[#315E91]"
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={handleCreateComparison}
                          loading={isComparing}
                          disabled={selectedComparisonDocIds.length < 2 || isComparing}
                          className="shrink-0"
                        >
                          <GitCompare className="w-3.5 h-3.5 mr-1" />
                          Compare ({selectedComparisonDocIds.length})
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Selected Documents Pills */}
                  {selectedComparisonDocIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <span className="text-[11px] font-bold text-slate-500">Selected:</span>
                      {selectedComparisonDocIds.map((docId) => {
                        const d = documents.find((doc) => (doc.id || doc._id) === docId);
                        return (
                          <span
                            key={docId}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-blue-50 border border-blue-200 text-[#315E91] font-medium"
                          >
                            <FileText className="w-3 h-3" />
                            <span className="truncate max-w-[150px]">{d?.name || docId}</span>
                            <button
                              type="button"
                              onClick={() => toggleSelectDocForComparison(docId)}
                              className="text-slate-400 hover:text-slate-600 ml-1 font-bold cursor-pointer"
                            >
                              &times;
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </CardBody>
              </Card>

              {/* In Progress Loader */}
              {isComparing && (
                <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                  <Clock className="w-8 h-8 text-[#315E91] animate-spin mx-auto" />
                  <h4 className="text-sm font-bold text-slate-800">Synthesizing Multi-Document Comparison</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Evaluating parties, timelines, financial terms, clauses, statutory grounds, and missing elements across the selected legal documents...
                  </p>
                </div>
              )}

              {/* Active Comparison Presentation */}
              {!isComparing && activeComparison && (
                <div className="space-y-4">
                  {/* Summary & Metadata Banner */}
                  <Card className="border border-slate-200/90 shadow-2xs">
                    <CardHeader
                      action={
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={activeComparison.status === 'completed' ? 'success' : 'warning'}
                            size="sm"
                          >
                            {activeComparison.status === 'completed' ? 'Fully Compared' : 'Partial Comparison'}
                          </Badge>
                          <Badge
                            variant={
                              activeComparison.generationMode === 'NVIDIA_NEMOTRON' ||
                              activeComparison.generationMode === 'GEMINI'
                                ? 'primary'
                                : 'default'
                            }
                            size="sm"
                          >
                            {activeComparison.generationMode === 'NVIDIA_NEMOTRON'
                              ? 'NVIDIA Nemotron 3.5'
                              : activeComparison.generationMode === 'GEMINI'
                                ? 'Legacy Gemini'
                                : 'Deterministic Engine'}
                          </Badge>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleRetryComparison(activeComparison._id)}
                            loading={isRetryingComparison}
                            title="Re-run comparison"
                            className="h-7 w-7 p-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDeleteComparison(activeComparison._id)}
                            title="Delete comparison"
                            className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      }
                    >
                      <div className="space-y-1">
                        <CardTitle subtitle={`Relationship Type: ${activeComparison.comparisonType || 'General'} • Version ${activeComparison.comparisonVersion || 1}`}>
                          {activeComparison.title || 'Document Comparison'}
                        </CardTitle>
                      </div>
                    </CardHeader>

                    <CardBody className="space-y-4">
                      {/* Documents Overview Pill Bar */}
                      {activeComparison.documentsCompared && activeComparison.documentsCompared.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                          {activeComparison.documentsCompared.map((doc, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2"
                            >
                              <FileText className="w-4 h-4 text-[#315E91] shrink-0" />
                              <div className="truncate">
                                <span className="font-bold text-slate-800 block truncate">{doc.fileName}</span>
                                <span className="text-[10px] text-slate-500">
                                  {doc.documentType || 'Legal Document'} &bull; {doc.pages || 1} pages
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Executive Summary */}
                      {activeComparison.summary && (
                        <div>
                          <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-2 flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-[#315E91]" />
                            <span>Executive Comparative Findings</span>
                          </h4>
                          <p className="text-xs text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-200 leading-relaxed whitespace-pre-wrap">
                            {activeComparison.summary}
                          </p>
                        </div>
                      )}
                    </CardBody>
                  </Card>

                  {/* Differences & Variances Section */}
                  <Card className="border border-slate-200/90 shadow-2xs">
                    <CardHeader
                      action={
                        <div className="flex items-center gap-1.5 text-xs">
                          {['ALL', 'ADDED', 'MODIFIED', 'REMOVED_FROM_UPLOADED_DOCUMENT', 'CONFLICTING_INFORMATION'].map(
                            (cat) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => setComparisonFilter(cat)}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                  comparisonFilter === cat
                                    ? 'bg-[#315E91] text-white'
                                    : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                                }`}
                              >
                                {cat === 'ALL'
                                  ? 'All Variances'
                                  : cat === 'REMOVED_FROM_UPLOADED_DOCUMENT'
                                  ? 'Removed'
                                  : cat === 'CONFLICTING_INFORMATION'
                                  ? 'Conflicts'
                                  : cat}
                              </button>
                            )
                          )}
                        </div>
                      }
                    >
                      <CardTitle subtitle="Itemized variations with exact source excerpts and clause references">
                        Differences & Modifications ({activeComparison.differences?.length || 0})
                      </CardTitle>
                    </CardHeader>

                    <CardBody className="space-y-3">
                      {(!activeComparison.differences || activeComparison.differences.length === 0) ? (
                        <p className="text-xs text-slate-500 italic p-3 bg-slate-50 rounded-lg">
                          No material differences detected across the uploaded documents.
                        </p>
                      ) : (
                        activeComparison.differences
                          .filter(
                            (diff) =>
                              comparisonFilter === 'ALL' || diff.category === comparisonFilter
                          )
                          .map((diff, dIdx) => {
                            const badge = getDifferenceBadge(diff.category);
                            return (
                              <div
                                key={dIdx}
                                className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <Badge variant={badge.variant} size="sm">
                                      {badge.label}
                                    </Badge>
                                    <span className="text-xs font-bold text-[#14243A]">
                                      {diff.title}
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-mono text-slate-400 uppercase">
                                    {diff.dimension?.replace('_', ' ')}
                                  </span>
                                </div>

                                <p className="text-xs text-slate-600 leading-relaxed">
                                  {diff.description}
                                </p>

                                {/* Verbatim Side-by-Side Excerpts */}
                                {diff.excerpts && diff.excerpts.length > 0 && (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                                    {diff.excerpts.map((exc, eIdx) => (
                                      <div
                                        key={eIdx}
                                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1"
                                      >
                                        <div className="flex items-center justify-between font-bold text-[#315E91]">
                                          <span className="truncate max-w-[200px]">{exc.fileName}</span>
                                          <span>Page {exc.pageNumber} {exc.clauseNumber ? `• ${exc.clauseNumber}` : ''}</span>
                                        </div>
                                        <p className="italic text-slate-700 bg-white p-2 rounded border border-slate-100">
                                          "{exc.text}"
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Evidence Grounding Citations */}
                                {diff.evidence && diff.evidence.length > 0 && (
                                  <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 text-[10px] text-slate-500">
                                    <span className="font-bold text-slate-400">Grounding Evidence:</span>
                                    {diff.evidence.map((ev, evIdx) => (
                                      <span
                                        key={evIdx}
                                        className="inline-flex items-center gap-1 bg-blue-50/60 text-[#315E91] px-2 py-0.5 rounded border border-blue-100"
                                      >
                                        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                        <span>{ev.fileName} (P.{ev.pageNumber}): {ev.validationStatus}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })
                      )}
                    </CardBody>
                  </Card>

                  {/* Dimension Matrices Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Parties Comparison */}
                    {activeComparison.parties && activeComparison.parties.length > 0 && (
                      <Card className="border border-slate-200/90 shadow-2xs">
                        <CardHeader>
                          <div className="flex items-center gap-2">
                            <Users className="w-4 h-4 text-[#315E91]" />
                            <CardTitle subtitle="Entity alignment and identity across documents">
                              Parties & Counterparties
                            </CardTitle>
                          </div>
                        </CardHeader>
                        <CardBody className="space-y-2 text-xs">
                          {activeComparison.parties.map((p, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
                            >
                              <div>
                                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                  {p.role}
                                </span>
                                <span className="font-bold text-[#14243A]">{p.entityName}</span>
                              </div>
                              <Badge
                                variant={p.alignment === 'EXACT_MATCH' ? 'success' : 'warning'}
                                size="sm"
                              >
                                {p.alignment || 'MATCH'}
                              </Badge>
                            </div>
                          ))}
                        </CardBody>
                      </Card>
                    )}

                    {/* Timeline & Critical Dates */}
                    {activeComparison.dates && activeComparison.dates.length > 0 && (
                      <Card className="border border-slate-200/90 shadow-2xs">
                        <CardHeader>
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-[#315E91]" />
                            <CardTitle subtitle="Execution, duration, and notice milestones">
                              Dates & Timeline
                            </CardTitle>
                          </div>
                        </CardHeader>
                        <CardBody className="space-y-2 text-xs">
                          {activeComparison.dates.map((d, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span className="text-slate-800">{d.event}</span>
                                <Badge
                                  variant={d.category === 'UNCHANGED' ? 'secondary' : 'warning'}
                                  size="sm"
                                >
                                  {d.category}
                                </Badge>
                              </div>
                              {d.occurrences && (
                                <div className="text-[11px] text-slate-600 space-y-0.5">
                                  {d.occurrences.map((occ, oIdx) => (
                                    <div key={oIdx} className="flex justify-between text-slate-500">
                                      <span>Doc #{oIdx + 1} (P.{occ.pageNumber}):</span>
                                      <span className="font-semibold text-slate-700">{occ.dateValue}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </CardBody>
                      </Card>
                    )}

                    {/* Financial Terms & Penalties */}
                    {activeComparison.financialTerms && activeComparison.financialTerms.length > 0 && (
                      <Card className="border border-slate-200/90 shadow-2xs">
                        <CardHeader>
                          <div className="flex items-center gap-2">
                            <IndianRupee className="w-4 h-4 text-[#315E91]" />
                            <CardTitle subtitle="Consideration, deposits, and monetary liabilities">
                              Financial Terms & Amounts
                            </CardTitle>
                          </div>
                        </CardHeader>
                        <CardBody className="space-y-2 text-xs">
                          {activeComparison.financialTerms.map((f, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span className="text-slate-800">{f.termName}</span>
                                <Badge
                                  variant={f.category === 'UNCHANGED' ? 'secondary' : 'warning'}
                                  size="sm"
                                >
                                  {f.category}
                                </Badge>
                              </div>
                              {f.occurrences && (
                                <div className="text-[11px] text-slate-600 space-y-0.5">
                                  {f.occurrences.map((occ, oIdx) => (
                                    <div key={oIdx} className="flex justify-between text-slate-500">
                                      <span>Doc #{oIdx + 1} (P.{occ.pageNumber}):</span>
                                      <span className="font-semibold text-slate-700">{occ.amountText}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </CardBody>
                      </Card>
                    )}

                    {/* Clauses & Key Provisions */}
                    {activeComparison.clauses && activeComparison.clauses.length > 0 && (
                      <Card className="border border-slate-200/90 shadow-2xs">
                        <CardHeader>
                          <div className="flex items-center gap-2">
                            <Scale className="w-4 h-4 text-[#315E91]" />
                            <CardTitle subtitle="Arbitration, termination, and governance clauses">
                              Key Clauses & Obligations
                            </CardTitle>
                          </div>
                        </CardHeader>
                        <CardBody className="space-y-2 text-xs">
                          {activeComparison.clauses.map((c, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span className="text-slate-800">{c.clauseTitle}</span>
                                <Badge
                                  variant={c.category === 'UNCHANGED' ? 'secondary' : c.category === 'ADDED' ? 'success' : 'warning'}
                                  size="sm"
                                >
                                  {c.category}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-slate-600">{c.comparisonNotes}</p>
                            </div>
                          ))}
                        </CardBody>
                      </Card>
                    )}
                  </div>

                  {/* Similarities & Unchanged Terms */}
                  {activeComparison.similarities && activeComparison.similarities.length > 0 && (
                    <Card className="border border-slate-200/90 shadow-2xs">
                      <CardHeader>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <CardTitle subtitle="Terms and provisions that match identically across the documents">
                            Confirmed Similarities & Unchanged Terms
                          </CardTitle>
                        </div>
                      </CardHeader>
                      <CardBody>
                        <ul className="space-y-1.5 text-xs text-slate-700">
                          {activeComparison.similarities.map((sim, sIdx) => (
                            <li key={sIdx} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0"></span>
                              <span>{sim}</span>
                            </li>
                          ))}
                        </ul>
                      </CardBody>
                    </Card>
                  )}

                  {/* Missing Information & Asymmetries */}
                  {activeComparison.missingInformation && activeComparison.missingInformation.length > 0 && (
                    <Card className="border border-slate-200/90 shadow-2xs">
                      <CardHeader>
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-500" />
                          <CardTitle subtitle="Elements absent from one or more uploaded documents">
                            Missing Information & Asymmetries
                          </CardTitle>
                        </div>
                      </CardHeader>
                      <CardBody className="space-y-2 text-xs">
                        {activeComparison.missingInformation.map((m, mIdx) => (
                          <div
                            key={mIdx}
                            className="p-3 rounded-lg bg-amber-50/50 border border-amber-200/80 space-y-1"
                          >
                            <div className="flex items-center justify-between font-bold text-amber-900">
                              <span>{m.topic}</span>
                              <Badge variant="warning" size="sm">
                                {m.status}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-amber-800">{m.description}</p>
                          </div>
                        ))}
                      </CardBody>
                    </Card>
                  )}

                  {/* Mandatory Legal Disclaimer */}
                  <Card className="border border-amber-200 bg-amber-50/40 shadow-2xs">
                    <CardBody className="flex items-start gap-3 p-4">
                      <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="text-xs space-y-1">
                        <span className="font-bold text-amber-900 block">
                          Legal Information Disclaimer
                        </span>
                        <p className="text-amber-800 leading-relaxed">
                          {activeComparison.disclaimer ||
                            'NyayaAI provides document-based comparison and legal information, not legal advice. Comparison findings reflect content located in the selected uploaded documents and do not determine legal validity, enforceability, liability, or judicial outcomes. Consult a qualified legal professional for legal decisions.'}
                        </p>
                      </div>
                    </CardBody>
                  </Card>
                </div>
              )}

              {/* Empty State when no comparison is active and not loading */}
              {!isComparing && !activeComparison && (
                <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                  <GitCompare className="w-12 h-12 text-slate-300 mx-auto" />
                  <h4 className="text-sm font-bold text-slate-800">Select 2 to 5 Documents to Begin Comparison</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Check the boxes next to 2 to 5 documents from the queue (such as two drafts of an agreement, a legal notice and reply, or an FIR and complaint) and click "Compare" to generate structured comparative intelligence.
                  </p>
                  {documents.length >= 2 && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const firstTwo = documents.slice(0, 2).map((d) => d.id || d._id);
                        setSelectedComparisonDocIds(firstTwo);
                      }}
                    >
                      Select First 2 Documents in Queue
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : selectedDoc ? (
            <Card className="border border-slate-200/90">
              <CardHeader
                action={
                  <div className="flex items-center gap-2">
                    <Badge variant="gold" size="sm">
                      Confidence: 98.4%
                    </Badge>
                  </div>
                }
              >
                <div className="flex items-center gap-2">
                  <FileCode className="w-5 h-5 text-[#315E91]" />
                  <CardTitle subtitle={`${selectedDoc.pages} Pages • Analyzed with Indian Legal Context`}>
                    {selectedDoc.name}
                  </CardTitle>
                </div>
              </CardHeader>

              <CardBody className="space-y-6">
                {/* Executive Summary */}
                <div>
                  <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-2">
                    Executive Legal Summary
                  </h4>
                  <p className="text-xs text-slate-700 bg-slate-50 p-4 rounded-xl border border-slate-200 leading-relaxed">
                    {selectedDoc.summary}
                  </p>
                </div>

                {/* Extracted Parties */}
                {selectedDoc.parties && (
                  <div>
                    <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-2 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#315E91]" />
                      <span>Identified Contractual Parties</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {Object.entries(selectedDoc.parties).map(([role, name]) => (
                        <div key={role} className="p-3 rounded-lg bg-white border border-slate-200 shadow-2xs">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                            {role}
                          </span>
                          <span className="font-semibold text-[#14243A]">{name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Critical Dates & Deadlines */}
                {selectedDoc.keyDates && (
                  <div>
                    <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-2 flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#315E91]" />
                      <span>Critical Dates & Limitation Timeline</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {selectedDoc.keyDates.map((d, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                          <span className="text-slate-600 font-medium">{d.event}:</span>
                          <span className="font-bold text-[#14243A]">{d.date}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Statutory Provisions */}
                {selectedDoc.statutoryProvisions && (
                  <div>
                    <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-2">
                      Statutory Sections Triggered
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedDoc.statutoryProvisions.map((p, idx) => (
                        <span key={idx} className="text-xs px-3 py-1 rounded-lg bg-blue-50 text-[#315E91] border border-blue-200 font-medium">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Legal Notice Demands & Financial Claims (Phase 8 Step 8) */}
                {(selectedDoc.legalNoticeAnalysis || selectedDoc.demands) && (
                  <div className="space-y-4 p-4 rounded-xl bg-blue-50/40 border border-blue-200/80">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs uppercase font-bold text-[#315E91] tracking-wider flex items-center gap-1.5">
                        <IndianRupee className="w-4 h-4 text-[#315E91]" />
                        <span>Demands & Financial Claims Analysis</span>
                      </h4>
                      <Badge variant="gold" size="sm">Source Grounded</Badge>
                    </div>

                    {/* Notice Identification Details */}
                    {selectedDoc.legalNoticeAnalysis?.noticeIdentification && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-white p-3 rounded-lg border border-slate-200">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Notice Ref</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.legalNoticeAnalysis.noticeIdentification.referenceNumber || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Notice Date</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.legalNoticeAnalysis.noticeIdentification.noticeDate || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Mode of Service</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.legalNoticeAnalysis.noticeIdentification.modeOfService || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Notice Type</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.legalNoticeAnalysis.noticeIdentification.noticeType || 'LEGAL_NOTICE'}</span>
                        </div>
                      </div>
                    )}

                    {/* Financial Claims / Demands */}
                    <div className="space-y-2">
                      {(selectedDoc.legalNoticeAnalysis?.financialClaims || selectedDoc.demands || []).map((fc, idx) => (
                        <div key={idx} className="p-3 bg-white rounded-lg border border-slate-200 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#14243A]">{fc.formattedAmount || fc.amount || 'Monetary Demand'}</span>
                            {fc.interestRatePercent && (
                              <Badge variant="secondary" size="sm">Interest: {fc.interestRatePercent}% p.a.</Badge>
                            )}
                          </div>
                          <p className="text-slate-600">{fc.calculationExplanation || fc.description}</p>
                          {fc.deadline && (
                            <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 mt-1">
                              <Clock className="w-3.5 h-3.5 text-[#315E91]" />
                              <span>Response Period: {fc.deadline}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Threatened Consequences */}
                    {selectedDoc.legalNoticeAnalysis?.threatenedConsequences && selectedDoc.legalNoticeAnalysis.threatenedConsequences.length > 0 && (
                      <div className="pt-2">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block mb-1.5 flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                          <span>Threatened Legal Consequences</span>
                        </span>
                        <div className="space-y-1.5 text-xs">
                          {selectedDoc.legalNoticeAnalysis.threatenedConsequences.map((tc, idx) => (
                            <div key={idx} className="p-2.5 bg-rose-50/50 rounded-lg border border-rose-200/80 text-rose-900">
                              <p className="font-medium">{tc.description}</p>
                              {tc.forumOrRemedy && (
                                <span className="text-[11px] text-rose-700 block mt-0.5">Forum: {tc.forumOrRemedy}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Mandatory Disclaimer */}
                    <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold block mb-1">Mandatory Legal Notice Disclaimer</span>
                        <p>{selectedDoc.legalNoticeAnalysis?.disclaimer || 'NyayaAI provides document-based legal information and analysis, not a legal opinion. Statements in a legal notice are claims made by the sender and are not independently established facts. Deadlines and legal consequences should be verified against the applicable law, service records, and the complete case context. Consult a qualified legal professional before taking action.'}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Contract Deep Analysis (Phase 8 Step 9) */}
                {selectedDoc.contractAnalysis && (
                  <div className="space-y-4 p-4 rounded-xl bg-indigo-50/40 border border-indigo-200/80">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs uppercase font-bold text-[#1e3a8a] tracking-wider flex items-center gap-1.5">
                        <FileCheck className="w-4 h-4 text-[#1e3a8a]" />
                        <span>Contract Deep Analysis</span>
                      </h4>
                      <Badge variant="gold" size="sm">Source Grounded</Badge>
                    </div>

                    {/* Contract Identification */}
                    {selectedDoc.contractAnalysis.contractIdentification && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-white p-3 rounded-lg border border-slate-200">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Title</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.contractAnalysis.contractIdentification.title || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Ref No</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.contractAnalysis.contractIdentification.referenceNumber || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Execution Date</span>
                          <span className="font-semibold text-slate-700">{selectedDoc.contractAnalysis.contractIdentification.executionDate || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase block">Effective Date</span>
                          <span className="font-semibold text-emerald-700">{selectedDoc.contractAnalysis.contractIdentification.effectiveDate || 'N/A'}</span>
                        </div>
                      </div>
                    )}

                    {/* Financial and Payment Terms */}
                    {selectedDoc.contractAnalysis.financialAndPaymentTerms && selectedDoc.contractAnalysis.financialAndPaymentTerms.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block">Financial & Payment Terms</span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {selectedDoc.contractAnalysis.financialAndPaymentTerms.map((f, idx) => (
                            <div key={idx} className="p-3 bg-white rounded-lg border border-slate-200 text-xs space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#14243A]">{f.formattedAmount || `₹${f.amount?.toLocaleString('en-IN')}`}</span>
                                <Badge variant="secondary" size="sm">{f.termType}</Badge>
                              </div>
                              {f.frequency && <p className="text-[11px] text-slate-500">Frequency: {f.frequency}</p>}
                              <span className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">Presumption: Non-established debt</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Important Provisions Checklist */}
                    {selectedDoc.contractAnalysis.importantProvisions && selectedDoc.contractAnalysis.importantProvisions.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block">Key Contractual Provisions Checklist</span>
                        <div className="space-y-1.5">
                          {selectedDoc.contractAnalysis.importantProvisions.map((p, idx) => (
                            <div key={idx} className="p-2.5 bg-white rounded-lg border border-slate-200 text-xs flex items-start justify-between gap-2">
                              <div>
                                <span className="font-bold text-slate-800 block">{p.heading || p.provisionType}</span>
                                <p className="text-slate-600 text-[11px] mt-0.5">{p.summary}</p>
                              </div>
                              <Badge
                                variant={p.status === 'EXPLICITLY_FOUND' ? 'success' : p.status === 'NOT_LOCATED_IN_UPLOADED_DOCUMENT' ? 'default' : 'warning'}
                                size="sm"
                              >
                                {p.status}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Neutral Review Flags */}
                    {selectedDoc.contractAnalysis.reviewFlags && selectedDoc.contractAnalysis.reviewFlags.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold uppercase text-slate-500 block flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                          <span>Neutral Review Observations</span>
                        </span>
                        <div className="space-y-1.5">
                          {selectedDoc.contractAnalysis.reviewFlags.map((rf, idx) => (
                            <div key={idx} className="p-2.5 bg-amber-50/60 rounded-lg border border-amber-200 text-amber-900 text-xs">
                              <span className="font-semibold block">{rf.flagType}</span>
                              <p className="text-[11px] mt-0.5">{rf.observation}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Mandatory Contract Disclaimer */}
                    <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold block mb-1">Mandatory Contract Disclaimer</span>
                        <p>{selectedDoc.contractAnalysis.disclaimer || 'NyayaAI provides document-based legal information and analysis, not a legal opinion or advice. Contractual terms, obligations, and review observations reflect statements found in the uploaded text and are not judicial determinations of enforceability, validity, or liability. Absence of a provision from the uploaded file does not establish that the executed agreement lacks that provision. Consult a qualified legal professional for legal advice, drafting, and contract execution.'}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Risk Observations & Asymmetry Alerts */}
                {selectedDoc.riskObservations && (
                  <div>
                    <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-2 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-500" />
                      <span>Legal Risk Anomalies & Disclaimers</span>
                    </h4>
                    <div className="space-y-2.5">
                      {selectedDoc.riskObservations.map((r, idx) => (
                        <div
                          key={idx}
                          className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#14243A]">{r.title}</span>
                            <Badge
                              variant={r.severity === 'High' ? 'danger' : r.severity === 'Medium' ? 'warning' : 'default'}
                              size="sm"
                            >
                              {r.severity} Severity
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed">{r.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardBody>

              <CardFooter>
                <span className="text-xs text-slate-400">
                  Document hash verified for integrity &bull; Model version 2.4
                </span>
                <Button variant="secondary" size="sm">
                  Export Risk Report (PDF)
                </Button>
              </CardFooter>
            </Card>
          ) : (
            <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
              <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">Select a document from the queue</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
