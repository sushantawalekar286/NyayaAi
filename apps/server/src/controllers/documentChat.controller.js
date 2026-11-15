import mongoose from 'mongoose';
import Document from '../models/Document.js';
import DocumentChatSession from '../models/DocumentChatSession.js';
import DocumentChatMessage from '../models/DocumentChatMessage.js';
import storageService from '../services/storage.service.js';
import { generateDocumentChatAnswer } from '../services/ai.service.js';
import { verifyDocAccess } from './document.controller.js';

export const MANDATORY_DOCUMENT_CHAT_DISCLAIMER =
  'NyayaAI provides document-based legal information, not legal advice. Responses are generated from selected uploaded documents and may require review by a qualified legal professional.';

/**
 * POST /api/v1/documents/chat/sessions
 * Creates a new document-specific chat session with selected document IDs.
 * Enforces ownership / anti-IDOR validation for all selected documents.
 */
export const createChatSession = async (req, res) => {
  try {
    const userId = req.user._id;
    const { documentIds, title, caseId } = req.body;

    if (!documentIds || !Array.isArray(documentIds) || documentIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_DOCUMENTS',
          message: 'At least one valid document must be selected to start a chat session.',
        },
      });
    }

    // Validate each document ID format
    for (const docId of documentIds) {
      if (!mongoose.Types.ObjectId.isValid(docId)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_DOCUMENT_ID',
            message: `Invalid document ID format: ${docId}`,
          },
        });
      }
    }

    // Anti-IDOR: Verify each document exists and is accessible by the current user
    const documents = await Document.find({ _id: { $in: documentIds } });
    if (documents.length !== documentIds.length) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_FOUND',
          message: 'One or more of the selected documents could not be found.',
        },
      });
    }

    for (const doc of documents) {
      const access = await verifyDocAccess(req, doc);
      if (!access) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: `Access denied to document: ${doc.fileName} (${doc._id})`,
          },
        });
      }
    }

    // Build default session title if not specified
    let sessionTitle = (title || '').trim();
    if (!sessionTitle) {
      if (documents.length === 1) {
        sessionTitle = `Chat: ${documents[0].fileName}`;
      } else {
        sessionTitle = `Multi-doc Chat (${documents.length} documents)`;
      }
    }

    const session = await DocumentChatSession.create({
      ownerId: userId,
      caseId: caseId && mongoose.Types.ObjectId.isValid(caseId) ? caseId : null,
      documentIds,
      title: sessionTitle.slice(0, 200),
      status: 'active',
      messageCount: 0,
      lastMessageAt: new Date(),
    });

    const populated = await DocumentChatSession.findById(session._id).populate(
      'documentIds',
      'fileName documentCategory fileSizeBytes pageCount'
    );

    return res.status(201).json({
      success: true,
      data: populated,
      message: 'Document chat session created successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to create chat session: ' + error.message,
      },
    });
  }
};

/**
 * GET /api/v1/documents/chat/sessions
 * Lists active document chat sessions owned by the authenticated user.
 */
export const listChatSessions = async (req, res) => {
  try {
    const userId = req.user._id;
    const { caseId } = req.query;

    const query = { ownerId: userId, status: 'active' };
    if (caseId && mongoose.Types.ObjectId.isValid(caseId)) {
      query.caseId = caseId;
    }

    const sessions = await DocumentChatSession.find(query)
      .sort({ lastMessageAt: -1 })
      .populate('documentIds', 'fileName documentCategory fileSizeBytes pageCount')
      .lean();

    return res.status(200).json({
      success: true,
      data: sessions,
      count: sessions.length,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to list chat sessions: ' + error.message,
      },
    });
  }
};

/**
 * GET /api/v1/documents/chat/sessions/:sessionId
 * Retrieves a specific document chat session and verifies ownership (Anti-IDOR).
 */
export const getChatSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid session ID format' },
      });
    }

    const session = await DocumentChatSession.findById(sessionId).populate(
      'documentIds',
      'fileName documentCategory fileSizeBytes pageCount'
    );

    if (!session) {
      return res.status(404).json({
        success: false,
        error: { code: 'SESSION_NOT_FOUND', message: 'Chat session not found' },
      });
    }

    if (!session.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to access this chat session',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: session,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to retrieve chat session: ' + error.message,
      },
    });
  }
};

/**
 * DELETE /api/v1/documents/chat/sessions/:sessionId
 * Deletes a chat session and cascades deletion of its messages.
 */
export const deleteChatSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid session ID format' },
      });
    }

    const session = await DocumentChatSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: { code: 'SESSION_NOT_FOUND', message: 'Chat session not found' },
      });
    }

    if (!session.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to delete this chat session',
        },
      });
    }

    await DocumentChatMessage.deleteMany({ sessionId: session._id });
    await DocumentChatSession.deleteOne({ _id: session._id });

    return res.status(200).json({
      success: true,
      message: 'Chat session and associated messages deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to delete chat session: ' + error.message,
      },
    });
  }
};

/**
 * POST /api/v1/documents/chat/sessions/:sessionId/messages
 * Submits a question in the document chat session.
 * Enforces ownership, retrieves context from selected documents, invokes RAG, and saves messages.
 */
export const sendMessage = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { content, options } = req.body;

    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid session ID format' },
      });
    }

    const trimmedContent = (content || '').trim();
    if (!trimmedContent) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'EMPTY_MESSAGE',
          message: 'Message content cannot be empty.',
        },
      });
    }

    if (trimmedContent.length > 2000) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MESSAGE_TOO_LONG',
          message: 'Message content cannot exceed 2000 characters.',
        },
      });
    }

    // 1. Session verification & Anti-IDOR
    const session = await DocumentChatSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: { code: 'SESSION_NOT_FOUND', message: 'Chat session not found' },
      });
    }

    if (!session.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have authorization to send messages in this session',
        },
      });
    }

    // 2. Verify all selected documents are still accessible
    const documents = await Document.find({ _id: { $in: session.documentIds } });
    if (!documents || documents.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENTS_UNAVAILABLE',
          message: 'None of the documents associated with this chat session are currently available.',
        },
      });
    }

    for (const doc of documents) {
      const access = await verifyDocAccess(req, doc);
      if (!access) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: `Permission to access document ${doc.fileName} has been revoked.`,
          },
        });
      }
    }

    // 3. Save User Message
    const userMessage = await DocumentChatMessage.create({
      sessionId: session._id,
      ownerId: req.user._id,
      role: 'user',
      content: trimmedContent,
      citations: [],
    });

    // 4. Load recent conversation history (last 10 messages)
    const recentMessages = await DocumentChatMessage.find({ sessionId: session._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    const history = recentMessages.reverse().map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // 5. Gather extraction payloads for selected documents (for fallback/lexical RAG)
    const docPayloads = [];
    for (const doc of documents) {
      let segments = [];
      const extractionKey = `${doc.storageKey}.extraction.json`;
      try {
        const buffer = await storageService.readFile({ storageKey: extractionKey });
        const ext = JSON.parse(buffer.toString('utf-8'));
        if (ext.segments && ext.segments.length > 0) {
          segments = ext.segments;
        } else if (ext.paragraphs && ext.paragraphs.length > 0) {
          segments = ext.paragraphs.map((p, idx) => ({
            segmentIndex: idx,
            pageNumber: p.pageNumber || 1,
            startParagraph: idx,
            endParagraph: idx,
            charCount: p.text?.length || 0,
            text: p.text || '',
          }));
        } else if (ext.pages && ext.pages.length > 0) {
          segments = ext.pages.map((p, idx) => ({
            segmentIndex: idx,
            pageNumber: p.pageNumber || idx + 1,
            startParagraph: 0,
            endParagraph: 0,
            charCount: p.text?.length || 0,
            text: p.text || '',
          }));
        }
      } catch {
        // Extraction file not found
      }

      docPayloads.push({
        documentId: doc._id.toString(),
        fileName: doc.fileName,
        caseId: doc.caseId ? doc.caseId.toString() : null,
        category: doc.documentCategory || 'OTHER',
        segments,
      });
    }

    // 6. Invoke AI Document RAG Service
    let aiResponse;
    try {
      aiResponse = await generateDocumentChatAnswer({
        question: trimmedContent,
        ownerUserId: req.user._id.toString(),
        caseId: session.caseId ? session.caseId.toString() : null,
        selectedDocumentIds: session.documentIds.map((d) => d.toString()),
        history,
        documents: docPayloads,
        options: options || {},
      });
    } catch (aiErr) {
      // In case AI service is unavailable, provide graceful fallback
      aiResponse = {
        success: true,
        answer:
          'Document intelligence service is currently operating in offline mode. Based on the selected documents, please ensure they have been indexed or try again shortly.',
        citations: [],
        retrievalMetadata: { retrievalMode: 'OFFLINE_FALLBACK', chunksRetrieved: 0 },
        generationMode: 'DETERMINISTIC_FALLBACK',
        groundingStatus: 'UNABLE_TO_DETERMINE',
        model: 'offline-fallback',
        disclaimer: MANDATORY_DOCUMENT_CHAT_DISCLAIMER,
      };
    }

    // 7. Save Assistant Message
    const assistantMessage = await DocumentChatMessage.create({
      sessionId: session._id,
      ownerId: req.user._id,
      role: 'assistant',
      content: aiResponse.answer,
      citations: (aiResponse.citations || []).map((c) => ({
        documentId: String(c.documentId || ''),
        fileName: String(c.fileName || ''),
        pageNumber: typeof c.pageNumber === 'number' ? c.pageNumber : 1,
        clauseNumber: c.clauseNumber || null,
        excerpt: String(c.excerpt || ''),
        groundingScore: typeof c.groundingScore === 'number' ? c.groundingScore : 0,
        verificationStatus: c.verificationStatus || 'UNABLE_TO_DETERMINE',
      })),
      retrievalMetadata: aiResponse.retrievalMetadata || {},
      generationMode: aiResponse.generationMode || 'DETERMINISTIC_FALLBACK',
      groundingStatus: aiResponse.groundingStatus || 'UNABLE_TO_DETERMINE',
      model: aiResponse.model || 'deterministic-rag-v1',
    });

    // 8. Update Session stats
    session.messageCount = (session.messageCount || 0) + 2;
    session.lastMessageAt = new Date();
    await session.save();

    return res.status(200).json({
      success: true,
      data: {
        userMessage,
        assistantMessage,
        disclaimer: MANDATORY_DOCUMENT_CHAT_DISCLAIMER,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to process message: ' + error.message,
      },
    });
  }
};

/**
 * GET /api/v1/documents/chat/sessions/:sessionId/messages
 * Retrieves paginated messages for a given chat session.
 */
export const getMessages = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid session ID format' },
      });
    }

    const session = await DocumentChatSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: { code: 'SESSION_NOT_FOUND', message: 'Chat session not found' },
      });
    }

    if (!session.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have authorization to view messages in this session',
        },
      });
    }

    const messages = await DocumentChatMessage.find({ sessionId: session._id })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: messages,
      count: messages.length,
      disclaimer: MANDATORY_DOCUMENT_CHAT_DISCLAIMER,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to retrieve messages: ' + error.message,
      },
    });
  }
};
