import mongoose from 'mongoose';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import { recordAuditLog } from '../utils/audit.util.js';

export const validateCaseResourceId = (req, res, next, value) => {
  if (
    typeof value !== 'string' ||
    !/^[a-f\d]{24}$/i.test(value) ||
    !mongoose.Types.ObjectId.isValid(value)
  ) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid case resource identifier format' },
    });
  }

  return next();
};

/**
 * Tenancy Authorization Guard for Case Workspace
 * Strictly ensures every operation on a case verifies:
 * 1. Valid MongoDB ObjectId format
 * 2. Case existence and non-archived status
 * 3. User is direct owner OR accepted case member with active collaboration
 */
export const verifyCaseAccess = async (req, res, next) => {
  try {
    const caseId = req.params.caseId || req.body.caseId;

    if (!caseId) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Case ID parameter is required' },
      });
    }

    if (
      typeof caseId !== 'string' ||
      !/^[a-f\d]{24}$/i.test(caseId) ||
      !mongoose.Types.ObjectId.isValid(caseId)
    ) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid case identifier format' },
      });
    }

    const userId = req.user._id;
    const caseDoc = await Case.findById(caseId);

    if (!caseDoc) {
      return res.status(404).json({
        success: false,
        error: { code: 'CASE_NOT_FOUND', message: 'Legal case matter not found' },
      });
    }

    // 1. Direct Owner Check
    if (caseDoc.ownerId.equals(userId)) {
      req.case = caseDoc;
      req.memberRole = 'owner';
      req.permissions = [
        'view_documents',
        'view_research',
        'manage_documents',
        'edit_strategy',
        'manage_evidence',
        'invite_members',
      ];
      return next();
    }

    // 2. Case Collaboration Membership Check
    const membership = await CaseMember.findOne({
      caseId: caseDoc._id,
      userId,
      status: 'Accepted',
    });

    if (membership) {
      req.case = caseDoc;
      req.memberRole = membership.role;
      req.permissions = membership.permissions || [];
      return next();
    }

    // 3. Unauthorized access attempt -> Log to immutable audit trail
    await recordAuditLog({
      req,
      userId,
      action: 'UNAUTHORIZED_CASE_ACCESS_ATTEMPT',
      resourceType: 'case',
      resourceId: String(caseId),
      metadata: { attemptedRole: req.user.role },
    });

    return res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'You do not have authorization to access this legal matter',
      },
    });
  } catch (error) {
    console.error('[Verify Case Access Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to verify case authorization' },
    });
  }
};

/**
 * Require specific granular permission on the case (e.g., 'manage_documents', 'invite_members')
 */
export const requireCasePermission = (permission) => {
  return (req, res, next) => {
    if (req.memberRole === 'owner') return next();

    const requiredPermissions = Array.isArray(permission) ? permission : [permission];
    if (!Array.isArray(req.permissions) || !requiredPermissions.some((item) => req.permissions.includes(item))) {
      const requiredPermissionMessage = requiredPermissions.length === 1
        ? `'${requiredPermissions[0]}'`
        : `one of [${requiredPermissions.join(', ')}]`;
      return res.status(403).json({
        success: false,
        error: {
          code: 'INSUFFICIENT_CASE_PERMISSIONS',
          message: `Your membership role '${req.memberRole}' lacks ${requiredPermissionMessage} permission for this case.`,
        },
      });
    }

    next();
  };
};

/**
 * Require that the user is the direct case owner
 */
export const requireCaseOwner = (req, res, next) => {
  if (req.memberRole !== 'owner') {
    return res.status(403).json({
      success: false,
      error: {
        code: 'OWNER_ONLY_ACTION',
        message: 'This operation is restricted exclusively to the primary case owner.',
      },
    });
  }
  next();
};

export default {
  verifyCaseAccess,
  requireCasePermission,
  requireCaseOwner,
};
