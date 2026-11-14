import TimelineEvent, { TIMELINE_EVENT_TYPES } from '../models/TimelineEvent.js';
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

    const event = await TimelineEvent.create({
      caseId: caseDoc._id,
      eventDate: new Date(eventDate),
      title: title.trim(),
      description: description.trim(),
      eventType,
      orderSummary: orderSummary ? orderSummary.trim() : null,
      nextSteps: nextSteps ? nextSteps.trim() : null,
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
 * Retrieve chronological case milestones and orders
 */
export const listTimelineEvents = async (req, res) => {
  try {
    const caseDoc = req.case;

    const events = await TimelineEvent.find({ caseId: caseDoc._id }).sort({ eventDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: {
        events,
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
