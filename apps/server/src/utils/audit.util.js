import AuditLog from '../models/AuditLog.js';

/**
 * Safely record an immutable audit log entry in MongoDB.
 * Never throws unhandled exceptions so operational user requests continue.
 */
export const recordAuditLog = async ({
  req,
  userId = null,
  action,
  resourceType,
  resourceId = null,
  metadata = null,
}) => {
  try {
    const ipAddress = req?.headers['x-forwarded-for']?.split(',')[0]?.trim() || req?.socket?.remoteAddress || req?.ip || '127.0.0.1';
    const userAgent = req?.headers['user-agent'] || null;

    // Resolve userId from param or authenticated session if present
    const resolvedUserId = userId || req?.user?._id || req?.user?.id || null;

    await AuditLog.create({
      userId: resolvedUserId,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      ipAddress,
      userAgent,
      metadata,
    });
  } catch (error) {
    console.error(`[AuditLog Error] Failed to record audit log for action ${action}:`, error.message);
  }
};
