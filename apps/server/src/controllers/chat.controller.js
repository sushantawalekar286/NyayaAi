import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import { generateLegalChatAnswer, checkQdrantHealth } from '../services/ai.service.js';

/**
 * List conversations belonging to the authenticated user.
 * GET /api/v1/chat/conversations
 */
export const getConversations = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.caseId) {
      filter.caseId = req.query.caseId;
    }
    if (req.query.category) {
      filter.category = req.query.category;
    }

    const conversations = await Conversation.find(filter)
      .sort({ isPinned: -1, lastMessageAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: conversations,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Initialize a new conversation thread.
 * POST /api/v1/chat/conversations
 */
export const createConversation = async (req, res, next) => {
  try {
    const { title, category, caseId } = req.body;

    if (caseId) {
      // Verify case exists and user has access
      const caseDoc = await Case.findById(caseId);
      if (!caseDoc) {
        return res.status(404).json({
          success: false,
          error: 'Referenced case does not exist',
        });
      }

      const isOwner = caseDoc.ownerId.toString() === req.user._id.toString();
      if (!isOwner) {
        const isMember = await CaseMember.findOne({
          caseId,
          userId: req.user._id,
          status: 'accepted',
        });
        if (!isMember && req.user.role !== 'Admin') {
          return res.status(403).json({
            success: false,
            error: 'You are not authorized to link conversations to this case',
          });
        }
      }
    }

    const conversation = await Conversation.create({
      userId: req.user._id,
      title: title?.trim() || 'New Legal Inquiry',
      category: category || 'General',
      caseId: caseId || null,
      lastMessageAt: new Date(),
    });

    return res.status(201).json({
      success: true,
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve messages for a single conversation.
 * GET /api/v1/chat/conversations/:convId
 */
export const getConversationById = async (req, res, next) => {
  try {
    const { convId } = req.params;

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found',
      });
    }

    // Access control: creator or Admin
    if (
      conversation.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to access this conversation',
      });
    }

    const messages = await Message.find({ conversationId: convId })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: {
        conversation,
        messages,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Send user query; persists user message, calls AI RAG service, and persists assistant message.
 * POST /api/v1/chat/conversations/:convId/messages
 */
export const sendMessage = async (req, res, next) => {
  try {
    const { convId } = req.params;
    const content = req.body.content || req.body.message;

    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Message content is required and cannot be empty',
      });
    }

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found',
      });
    }

    if (
      conversation.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to post to this conversation',
      });
    }

    // 1. Persist User Message
    const userMessage = await Message.create({
      conversationId: convId,
      sender: 'user',
      content: content.trim(),
    });

    // 2. Fetch recent conversation history (last 8 messages)
    const recentMessages = await Message.find({
      conversationId: convId,
      _id: { $ne: userMessage._id },
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    const history = recentMessages.reverse().map((m) => ({
      sender: m.sender,
      content: m.content,
    }));

    // 3. Forward to Python FastAPI RAG Intelligence service
    let aiResponse;
    try {
      aiResponse = await generateLegalChatAnswer({
        userId: req.user._id,
        caseId: conversation.caseId,
        userMessage: content.trim(),
        history,
      });
    } catch (aiErr) {
      // In case of AI service connectivity failure, provide standard legal fallback
      aiResponse = {
        content:
          'NyayaAI Intelligence Engine is currently processing requests in fallback mode. The query has been registered. If statutory details are required, please verify with official gazette publications.',
        keyPoints: ['AI intelligence engine fallback mode active.'],
        relevantSections: [],
        citations: [],
        disclaimer:
          'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
        tokenUsage: 0,
        sourcesUsed: [],
      };
    }

    // 4. Persist Assistant Response
    const assistantMessage = await Message.create({
      conversationId: convId,
      sender: 'assistant',
      content: aiResponse.content,
      keyPoints: aiResponse.keyPoints || [],
      relevantSections: aiResponse.relevantSections || [],
      citations: aiResponse.citations || [],
      sourcesUsed: aiResponse.sourcesUsed || [],
      disclaimer: aiResponse.disclaimer || 'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
      tokenUsage: aiResponse.tokenUsage || 0,
    });

    // 5. Update Conversation metadata
    const updateFields = { lastMessageAt: new Date() };
    if (conversation.title === 'New Legal Inquiry') {
      // Generate clean title from initial query
      const truncated = content.trim().slice(0, 60);
      updateFields.title = truncated.length >= 60 ? `${truncated}...` : truncated;
    }
    await Conversation.findByIdAndUpdate(convId, updateFields);

    return res.status(201).json({
      success: true,
      data: {
        userMessage,
        assistantMessage,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete a conversation thread and all its messages.
 * DELETE /api/v1/chat/conversations/:convId
 */
export const deleteConversation = async (req, res, next) => {
  try {
    const { convId } = req.params;

    const conversation = await Conversation.findById(convId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found',
      });
    }

    if (
      conversation.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to delete this conversation',
      });
    }

    await Message.deleteMany({ conversationId: convId });
    await Conversation.findByIdAndDelete(convId);

    return res.status(200).json({
      success: true,
      message: 'Conversation and its messages have been successfully deleted',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Diagnostics & vector database status probe.
 * GET /api/v1/chat/vector-status
 */
export const getVectorStatus = async (req, res, next) => {
  try {
    const health = await checkQdrantHealth();
    return res.status(200).json({
      success: true,
      data: health,
    });
  } catch (error) {
    next(error);
  }
};
