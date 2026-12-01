import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import {
  generateLegalChatAnswer,
  streamLegalChatAnswer,
  checkQdrantHealth,
} from '../services/ai.service.js';

// In-memory registry of active generation controllers for cancellation
const activeGenerations = new Map();

/**
 * Helper to write a Server-Sent Event to the response stream.
 */
function sendSSE(res, eventName, data) {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  if (typeof res.flush === 'function') {
    res.flush();
  }
}

function processSSEBuffer(buffer, onFrame) {
  let normalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let boundary = normalized.indexOf('\n\n');
  let remaining = normalized;

  while (boundary !== -1) {
    const frame = remaining.slice(0, boundary);
    remaining = remaining.slice(boundary + 2);

    let eventName = 'message';
    const dataLines = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }

    if (dataLines.length > 0) {
      onFrame(eventName, dataLines.join('\n').trim());
    }
    boundary = remaining.indexOf('\n\n');
  }

  return remaining;
}

/**
 * List conversations belonging to the authenticated user.
 * GET /api/v1/chat/conversations
 */
export const getConversations = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };

    if (req.query.caseId) {
      if (mongoose.Types.ObjectId.isValid(req.query.caseId)) {
        filter.caseId = req.query.caseId;
      }
    }
    if (req.query.category) {
      filter.category = req.query.category;
    }
    if (req.query.status) {
      filter.status = req.query.status;
    } else {
      filter.status = 'active';
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const [conversations, total] = await Promise.all([
      Conversation.find(filter)
        .sort({ isPinned: -1, lastMessageAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('caseId', 'title caseRefNumber court status')
        .lean(),
      Conversation.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: conversations,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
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
      if (!mongoose.Types.ObjectId.isValid(caseId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid caseId format',
        });
      }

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
      status: 'active',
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

    if (!mongoose.Types.ObjectId.isValid(convId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversationId format',
      });
    }

    const conversation = await Conversation.findById(convId)
      .populate('caseId', 'title caseRefNumber court caseType status')
      .lean();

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
 * Update conversation metadata (title, category, isPinned, status).
 * PATCH /api/v1/chat/conversations/:convId
 */
export const updateConversation = async (req, res, next) => {
  try {
    const { convId } = req.params;
    const { title, category, isPinned, status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(convId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversationId format',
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
        error: 'You do not have permission to update this conversation',
      });
    }

    const updates = {};
    if (typeof title === 'string' && title.trim()) {
      updates.title = title.trim().slice(0, 150);
    }
    if (category) {
      updates.category = category;
    }
    if (typeof isPinned === 'boolean') {
      updates.isPinned = isPinned;
    }
    if (status && ['active', 'archived'].includes(status)) {
      updates.status = status;
    }

    const updated = await Conversation.findByIdAndUpdate(convId, updates, {
      new: true,
    }).lean();

    return res.status(200).json({
      success: true,
      data: updated,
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

    if (!mongoose.Types.ObjectId.isValid(convId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversationId format',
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
        error: 'You do not have permission to delete this conversation',
      });
    }

    // Stop active generation if any
    const activeCtrl = activeGenerations.get(convId);
    if (activeCtrl) {
      activeCtrl.abort();
      activeGenerations.delete(convId);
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
 * Send user query; persists user message and streams or returns assistant message.
 * POST /api/v1/chat/conversations/:convId/messages
 */
export const sendMessage = async (req, res, next) => {
  try {
    const { convId } = req.params;
    const content = req.body.content || req.body.message;
    const isStream =
      req.query.stream === 'true' ||
      req.body.stream === true ||
      req.headers.accept?.includes('text/event-stream');

    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Message content is required and cannot be empty',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(convId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversationId format',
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
      userId: req.user._id,
      sender: 'user',
      content: content.trim(),
      generationStatus: 'completed',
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

    // 3. Update Conversation title if default
    if (conversation.title === 'New Legal Inquiry') {
      const truncated = content.trim().slice(0, 60);
      const titleUpdate = truncated.length >= 60 ? `${truncated}...` : truncated;
      await Conversation.findByIdAndUpdate(convId, {
        title: titleUpdate,
        lastMessageAt: new Date(),
      });
    } else {
      await Conversation.findByIdAndUpdate(convId, { lastMessageAt: new Date() });
    }

    // ==========================================
    // STREAMING FLOW (Server-Sent Events)
    // ==========================================
    if (isStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const abortController = new AbortController();
      activeGenerations.set(convId, abortController);

      // Create placeholder assistant message in 'streaming' state
      const assistantMessage = await Message.create({
        conversationId: convId,
        userId: req.user._id,
        sender: 'assistant',
        content: '',
        generationStatus: 'streaming',
      });

      sendSSE(res, 'message_start', {
        userMessage: {
          _id: userMessage._id,
          content: userMessage.content,
          sender: 'user',
          createdAt: userMessage.createdAt,
        },
        assistantMessageId: assistantMessage._id,
      });

      let accumulatedContent = '';
      let sourcesPayload = null;
      let streamCompleted = false;
      let streamOpened = false;
      let finalized = false;

      const onClientClose = () => {
        if (!finalized && !res.writableEnded) {
          abortController.abort();
        }
      };
      req.on('close', onClientClose);

      try {
        const streamResponse = await streamLegalChatAnswer({
          userId: req.user._id,
          caseId: conversation.caseId,
          userMessage: content.trim(),
          history,
          signal: abortController.signal,
        });
        streamOpened = true;

        // Listen to SSE from Python AI Service
        await new Promise((resolve, reject) => {
          let buffer = '';
          let settled = false;

          const finish = (fn, arg) => {
            if (settled) return;
            settled = true;
            fn(arg);
          };

          const handleFrame = (currentEvent, dataStr) => {
            try {
              const parsed = JSON.parse(dataStr);
              if (currentEvent === 'token') {
                accumulatedContent += parsed.token || '';
                sendSSE(res, 'token', {
                  token: parsed.token || '',
                  accumulatedText: accumulatedContent,
                });
              } else if (currentEvent === 'source') {
                sourcesPayload = parsed;
                sendSSE(res, 'source', parsed);
              } else if (currentEvent === 'status') {
                sendSSE(res, 'status', parsed);
              } else if (currentEvent === 'error') {
                sendSSE(res, 'error', parsed);
              } else if (currentEvent === 'message_complete') {
                sourcesPayload = parsed;
                streamCompleted = true;
              }
            } catch (parseError) {
              sendSSE(res, 'error', {
                code: 'INVALID_AI_STREAM_FRAME',
                message: 'The AI service returned an invalid SSE data frame.',
              });
            }
          };

          streamResponse.data.on('data', (chunk) => {
            buffer += chunk.toString('utf8');
            buffer = processSSEBuffer(buffer, handleFrame);
          });

          streamResponse.data.on('end', () => {
            if (buffer.trim()) {
              processSSEBuffer(`${buffer}\n\n`, handleFrame);
              buffer = '';
            }
            finish(resolve);
          });
          streamResponse.data.on('close', () => finish(resolve));
          streamResponse.data.on('error', (err) => finish(reject, err));
          abortController.signal.addEventListener('abort', () => {
            streamResponse.data.destroy();
            finish(resolve);
          });
        });

        // Check if aborted
        if (abortController.signal.aborted) {
          finalized = true;
          await Message.findByIdAndUpdate(assistantMessage._id, {
            content: accumulatedContent || '[Generation stopped by user]',
            generationStatus: 'stopped',
          });
          sendSSE(res, 'status', { status: 'stopped', message: 'Generation cancelled' });
          res.end();
          return;
        }

        // Finalize assistant message
        const streamedContent = accumulatedContent.trim() || sourcesPayload?.content?.trim();
        const generationFailed =
          !streamCompleted ||
          !streamedContent ||
          sourcesPayload?.generationStatus === 'failed';
        const finalContent = streamCompleted && streamedContent
          ? streamedContent
          : '## Live Legal Analysis Unavailable\n\nThe AI service ended the response before a complete legal analysis was received. No verified legal conclusion was generated.';

        finalized = true;
        const updatedAssistant = await Message.findByIdAndUpdate(
          assistantMessage._id,
          {
            content: finalContent,
            keyPoints: sourcesPayload?.keyPoints || [],
            relevantSections: sourcesPayload?.relevantSections || [],
            citations: sourcesPayload?.citations || [],
            sourcesUsed: sourcesPayload?.sourcesUsed || [],
            disclaimer:
              sourcesPayload?.disclaimer ||
              'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
            tokenUsage: sourcesPayload?.tokenUsage || 0,
            generationStatus: generationFailed ? 'failed' : 'completed',
          },
          { new: true }
        ).lean();

        if (generationFailed && sourcesPayload?.generationStatus !== 'failed') {
          sendSSE(res, 'error', {
            code: 'INCOMPLETE_AI_STREAM',
            message: 'The AI service ended the response before a complete legal analysis was received.',
            partialContentLength: accumulatedContent.length,
          });
        }
        sendSSE(res, 'message_complete', { assistantMessage: updatedAssistant });
        res.end();
      } catch (streamErr) {
        if (finalized) return;
        console.error('[Chat SSE Stream Error]', streamErr?.code || '', streamErr?.message || streamErr);

        if (abortController.signal.aborted) {
          finalized = true;
          await Message.findByIdAndUpdate(assistantMessage._id, {
            content: accumulatedContent || '[Generation stopped by user]',
            generationStatus: 'stopped',
          });
          sendSSE(res, 'status', { status: 'stopped' });
          res.end();
          return;
        }

        if (streamOpened) {
          const incompleteMessage =
            'The AI service ended the response before a complete legal analysis was received.';
          finalized = true;
          const updatedAssistant = await Message.findByIdAndUpdate(
            assistantMessage._id,
            {
              content: `## Live Legal Analysis Unavailable\n\n${incompleteMessage} No verified legal conclusion was generated.`,
              keyPoints: ['Live legal synthesis was interrupted before completion; no fabricated analysis was generated.'],
              relevantSections: sourcesPayload?.relevantSections || [],
              citations: sourcesPayload?.citations || [],
              sourcesUsed: sourcesPayload?.sourcesUsed || [],
              disclaimer:
                sourcesPayload?.disclaimer ||
                'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
              generationStatus: 'failed',
            },
            { new: true }
          ).lean();

          sendSSE(res, 'error', {
            code: 'INCOMPLETE_AI_STREAM',
            message: incompleteMessage,
            partialContentLength: accumulatedContent.length,
          });
          sendSSE(res, 'message_complete', { assistantMessage: updatedAssistant });
          res.end();
          return;
        }

        const errorMessage =
          'Live legal AI generation is unavailable. No verified legal conclusion was generated.';
        finalized = true;
        const updatedAssistant = await Message.findByIdAndUpdate(
          assistantMessage._id,
          {
            content: `## Live Legal Analysis Unavailable\n\n${errorMessage}\n\nNo verified legal conclusion was generated.`,
            keyPoints: ['Live legal synthesis is unavailable; no fabricated analysis was generated.'],
            relevantSections: [],
            citations: [],
            sourcesUsed: [],
            disclaimer:
              'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
            generationStatus: 'failed',
          },
          { new: true }
        ).lean();

        sendSSE(res, 'error', { code: 'LIVE_GENERATION_UNAVAILABLE', message: errorMessage });
        sendSSE(res, 'message_complete', { assistantMessage: updatedAssistant });
        res.end();
      } finally {
        req.off?.('close', onClientClose);
        activeGenerations.delete(convId);
      }
      return;
    }

    // ==========================================
    // SYNCHRONOUS JSON FLOW
    // ==========================================
    let aiResponse;
    try {
      aiResponse = await generateLegalChatAnswer({
        userId: req.user._id,
        caseId: conversation.caseId,
        userMessage: content.trim(),
        history,
      });
    } catch (aiErr) {
      aiResponse = {
        content:
          '## Live Legal Analysis Unavailable\n\nLive legal AI generation is unavailable. No verified legal conclusion was generated.',
        keyPoints: ['Live legal synthesis is unavailable; no fabricated analysis was generated.'],
        relevantSections: [],
        citations: [],
        disclaimer:
          'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
        tokenUsage: 0,
        sourcesUsed: [],
        status: 'live_generation_unavailable',
      };
    }

    const assistantMessage = await Message.create({
      conversationId: convId,
      userId: req.user._id,
      sender: 'assistant',
      content: aiResponse.content,
      keyPoints: aiResponse.keyPoints || [],
      relevantSections: aiResponse.relevantSections || [],
      citations: aiResponse.citations || [],
      sourcesUsed: aiResponse.sourcesUsed || [],
      disclaimer:
        aiResponse.disclaimer ||
        'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
      tokenUsage: aiResponse.tokenUsage || 0,
      generationStatus:
        aiResponse.status === 'live_generation_unavailable' ? 'failed' : 'completed',
    });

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
 * Stop active ongoing generation for a conversation.
 * POST /api/v1/chat/conversations/:convId/stop
 */
export const stopGeneration = async (req, res, next) => {
  try {
    const { convId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(convId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversationId format',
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
        error: 'You do not have permission to manage this conversation',
      });
    }

    const activeCtrl = activeGenerations.get(convId);
    let wasAborted = false;
    if (activeCtrl) {
      activeCtrl.abort();
      activeGenerations.delete(convId);
      wasAborted = true;
    }

    // Update any streaming messages to 'stopped'
    await Message.updateMany(
      { conversationId: convId, generationStatus: 'streaming' },
      { $set: { generationStatus: 'stopped' } }
    );

    return res.status(200).json({
      success: true,
      message: wasAborted ? 'AI generation request cancelled successfully' : 'No active generation found to stop',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Regenerate an assistant response.
 * POST /api/v1/chat/conversations/:convId/messages/:messageId/regenerate
 */
export const regenerateMessage = async (req, res, next) => {
  try {
    const { convId, messageId } = req.params;

    if (
      !mongoose.Types.ObjectId.isValid(convId) ||
      !mongoose.Types.ObjectId.isValid(messageId)
    ) {
      return res.status(400).json({
        success: false,
        error: 'Invalid conversationId or messageId format',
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
        error: 'You do not have permission to regenerate messages in this conversation',
      });
    }

    const targetMessage = await Message.findOne({
      _id: messageId,
      conversationId: convId,
      sender: 'assistant',
    });

    if (!targetMessage) {
      return res.status(404).json({
        success: false,
        error: 'Target assistant message not found',
      });
    }

    // Find preceding user query
    const precedingUserMessage = await Message.findOne({
      conversationId: convId,
      sender: 'user',
      createdAt: { $lt: targetMessage.createdAt },
    }).sort({ createdAt: -1 });

    if (!precedingUserMessage) {
      return res.status(400).json({
        success: false,
        error: 'No preceding user query found to regenerate response',
      });
    }

    // Fetch prior history
    const priorMessages = await Message.find({
      conversationId: convId,
      createdAt: { $lt: precedingUserMessage.createdAt },
    })
      .sort({ createdAt: -1 })
      .limit(6)
      .lean();

    const history = priorMessages.reverse().map((m) => ({
      sender: m.sender,
      content: m.content,
    }));

    let aiResponse;
    try {
      aiResponse = await generateLegalChatAnswer({
        userId: req.user._id,
        caseId: conversation.caseId,
        userMessage: precedingUserMessage.content,
        history,
      });
    } catch (aiErr) {
      aiResponse = {
        content:
          '## Live Legal Analysis Unavailable\n\nLive legal AI regeneration is unavailable. No verified legal conclusion was generated.',
        keyPoints: ['Live legal synthesis is unavailable; no fabricated analysis was generated.'],
        relevantSections: [],
        citations: [],
        sourcesUsed: [],
        disclaimer:
          'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
        tokenUsage: 0,
        status: 'live_generation_unavailable',
      };
    }

    const updatedMessage = await Message.findByIdAndUpdate(
      messageId,
      {
        content: aiResponse.content,
        keyPoints: aiResponse.keyPoints || [],
        relevantSections: aiResponse.relevantSections || [],
        citations: aiResponse.citations || [],
        sourcesUsed: aiResponse.sourcesUsed || [],
        disclaimer:
          aiResponse.disclaimer ||
          'NyayaAI provides legal intelligence and research assistance, not formal legal counsel.',
        tokenUsage: aiResponse.tokenUsage || 0,
        generationStatus:
          aiResponse.status === 'live_generation_unavailable' ? 'failed' : 'completed',
      },
      { new: true }
    ).lean();

    return res.status(200).json({
      success: true,
      data: updatedMessage,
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