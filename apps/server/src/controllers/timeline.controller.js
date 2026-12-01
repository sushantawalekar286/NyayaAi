import mongoose from 'mongoose';
import TimelineEvent, { TIMELINE_EVENT_TYPES } from '../models/TimelineEvent.js';
import Document from '../models/Document.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * POST /api/v1/cases/:caseId/timeline
 * Add a hearing milestone, order summary, or court order entry
 */
export const createTimelineEvent = async (req, res) => {
  try {
    const caseDoc = req.case;
    const {
      eventDate,
      title,
      description,
      eventType,
      orderSummary,
      nextSteps,
      documentId,
      pageNumber,
      sourceExcerpt,
      dateCertainty,
    } = req.body;

    if (!eventDate) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Event date is required' },
      });
    }

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Event title is required' },
      });
    }

    if (!description || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Event description is required' },
      });
    }

    if (!eventType || !TIMELINE_EVENT_TYPES.includes(eventType)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EVENT_TYPE',
          message: `Valid eventType is required. Allowed: ${TIMELINE_EVENT_TYPES.join(', ')}`,
        },
      });
    }

    // Tenancy guard: verify document reference belongs strictly to this case
    let validatedDocId = null;
    if (documentId) {
      if (
        typeof documentId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(documentId) ||
        !mongoose.Types.ObjectId.isValid(documentId)
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid document identifier format' },
        });
      }
      const doc = await Document.findOne({ _id: documentId, caseId: caseDoc._id });
      if (!doc) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
            message: 'Referenced document does not belong to this legal matter',
          },
        });
      }
      validatedDocId = doc._id;
    }

    const event = await TimelineEvent.create({
      caseId: caseDoc._id,
      eventDate: new Date(eventDate),
      title: title.trim(),
      description: description.trim(),
      eventType,
      orderSummary: orderSummary ? orderSummary.trim() : null,
      nextSteps: nextSteps ? nextSteps.trim() : null,
      source: 'manual',
      documentId: validatedDocId,
      pageNumber: pageNumber || null,
      sourceExcerpt: sourceExcerpt ? sourceExcerpt.trim() : null,
      dateCertainty: dateCertainty || 'exact',
      isVerified: true, // Manual entry authored by case member
      verifiedBy: req.user._id,
      verifiedAt: new Date(),
    });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'TIMELINE_EVENT_CREATE',
      resourceType: 'timeline_event',
      resourceId: event._id.toString(),
      metadata: { title: event.title, eventType: event.eventType },
    });

    return res.status(201).json({
      success: true,
      data: {
        event,
      },
      message: 'Timeline milestone recorded successfully',
    });
  } catch (error) {
    console.error('[Create Timeline Event Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to record timeline event: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/timeline
 * Retrieve chronological case milestones and orders with filtering
 */
export const listTimelineEvents = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { source, isVerified, eventType, sortOrder } = req.query;

    const filter = { caseId: caseDoc._id };
    if (source) filter.source = source;
    if (isVerified !== undefined) filter.isVerified = isVerified === 'true';
    if (eventType && TIMELINE_EVENT_TYPES.includes(eventType)) filter.eventType = eventType;

    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const events = await TimelineEvent.find(filter)
      .populate('documentId', 'fileName documentCategory')
      .populate('verifiedBy', 'fullName email')
      .sort({ eventDate: sortDir, createdAt: sortDir });

    return res.status(200).json({
      success: true,
      data: {
        events,
        count: events.length,
      },
      message: 'Case timeline retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve timeline: ' + error.message },
    });
  }
};

/**
 * PUT /api/v1/cases/:caseId/timeline/:eventId
 * Update / correct a timeline milestone
 */
export const updateTimelineEvent = async (req, res) => {
  const caseDoc = req.case;
  const { eventId } = req.params;

  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid timeline event identifier format' },
    });
  }

  try {
    const event = await TimelineEvent.findById(eventId);
    if (!event || !event.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'EVENT_NOT_FOUND', message: 'Timeline milestone not found in this legal matter' },
      });
    }

    const { eventDate, title, description, eventType, orderSummary, nextSteps, dateCertainty } = req.body;

    if (eventDate) event.eventDate = new Date(eventDate);
    if (title && title.trim()) event.title = title.trim();
    if (description && description.trim()) event.description = description.trim();
    if (eventType && TIMELINE_EVENT_TYPES.includes(eventType)) event.eventType = eventType;
    if (orderSummary !== undefined) event.orderSummary = orderSummary ? orderSummary.trim() : null;
    if (nextSteps !== undefined) event.nextSteps = nextSteps ? nextSteps.trim() : null;
    if (dateCertainty) event.dateCertainty = dateCertainty;

    await event.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'TIMELINE_EVENT_UPDATE',
      resourceType: 'timeline_event',
      resourceId: event._id.toString(),
      metadata: { title: event.title, eventType: event.eventType },
    });

    return res.status(200).json({
      success: true,
      data: { event },
      message: 'Timeline milestone updated successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update timeline event: ' + error.message },
    });
  }
};

/**
 * DELETE /api/v1/cases/:caseId/timeline/:eventId
 * Remove or reject an AI-extracted milestone
 */
export const deleteTimelineEvent = async (req, res) => {
  const caseDoc = req.case;
  const { eventId } = req.params;

  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid timeline event identifier format' },
    });
  }

  try {
    const event = await TimelineEvent.findById(eventId);
    if (!event || !event.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'EVENT_NOT_FOUND', message: 'Timeline milestone not found in this legal matter' },
      });
    }

    await TimelineEvent.findByIdAndDelete(eventId);

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'TIMELINE_EVENT_DELETE',
      resourceType: 'timeline_event',
      resourceId: String(eventId),
      metadata: { deletedTitle: event.title, source: event.source },
    });

    return res.status(200).json({
      success: true,
      data: { deletedEventId: eventId },
      message: 'Timeline milestone removed successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete timeline event: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/timeline/:eventId/verify
 * Confirm and verify an AI-extracted milestone after human review
 */
export const verifyTimelineEvent = async (req, res) => {
  const caseDoc = req.case;
  const userId = req.user._id;
  const { eventId } = req.params;

  if (!eventId || !mongoose.Types.ObjectId.isValid(eventId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid timeline event identifier format' },
    });
  }

  try {
    const event = await TimelineEvent.findById(eventId);
    if (!event || !event.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'EVENT_NOT_FOUND', message: 'Timeline milestone not found in this legal matter' },
      });
    }

    event.isVerified = true;
    event.verifiedBy = userId;
    event.verifiedAt = new Date();
    await event.save();

    await recordAuditLog({
      req,
      userId,
      action: 'TIMELINE_EVENT_VERIFY',
      resourceType: 'timeline_event',
      resourceId: event._id.toString(),
      metadata: { title: event.title },
    });

    return res.status(200).json({
      success: true,
      data: { event },
      message: `Timeline milestone '${event.title}' verified successfully.`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to verify timeline event: ' + error.message },
    });
  }
};
