import User from '../models/User.js';
import Session from '../models/Session.js';
import AuditLog from '../models/AuditLog.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * GET /api/v1/admin/users
 * Paginated list of registered users with search and filter
 */
export const listUsers = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const { role, status, search } = req.query;
    const filter = {};

    if (role && role !== 'All') {
      filter.role = role;
    }

    if (status !== undefined && status !== 'All') {
      if (status === 'active' || status === 'true') filter.isActive = true;
      if (status === 'inactive' || status === 'suspended' || status === 'false') filter.isActive = false;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      filter.$or = [{ fullName: searchRegex }, { email: searchRegex }];
    }

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-passwordHash -resetPasswordTokenHash -resetPasswordExpires'),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        users: users.map((u) => u.toSafeObject()),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      message: 'Users retrieved successfully',
    });
  } catch (error) {
    console.error('[Admin List Users Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve users: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/admin/users/:userId
 */
export const getUserById = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).select('-passwordHash -resetPasswordTokenHash -resetPasswordExpires');

    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const activeSessionsCount = await Session.countDocuments({
      userId: user._id,
      expiresAt: { $gt: new Date() },
      revokedAt: null,
    });

    return res.status(200).json({
      success: true,
      data: {
        user: user.toSafeObject(),
        activeSessionsCount,
      },
      message: 'User details retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve user: ' + error.message },
    });
  }
};

/**
 * PATCH /api/v1/admin/users/:userId/status
 * Activate or suspend a user account
 */
export const updateUserStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isActive } = req.body;

    if (isActive === undefined || typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'isActive boolean flag is required' },
      });
    }

    // Prevent accidental self-lockout
    if (userId === req.user._id.toString() && !isActive) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'SELF_LOCKOUT_FORBIDDEN',
          message: 'Security policy violation: Administrators cannot deactivate their own account.',
        },
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const previousStatus = user.isActive;
    user.isActive = isActive;
    await user.save();

    // If account was deactivated, revoke all its active sessions immediately
    if (!isActive) {
      await Session.deleteMany({ userId: user._id });
    }

    // Audit log
    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'ADMIN_USER_STATUS_CHANGE',
      resourceType: 'user',
      resourceId: user._id.toString(),
      metadata: { targetEmail: user.email, previousStatus, newStatus: isActive },
    });

    return res.status(200).json({
      success: true,
      data: {
        user: user.toSafeObject(),
      },
      message: `User account has been ${isActive ? 'activated' : 'deactivated'} successfully`,
    });
  } catch (error) {
    console.error('[Admin Update Status Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update user status: ' + error.message },
    });
  }
};

/**
 * PATCH /api/v1/admin/users/:userId/role
 * Change a user's role
 */
export const updateUserRole = async (req, res) => {
  try {
    const { userId } = req.params;
    const { role } = req.body;

    const allowedRoles = ['Citizen', 'Law Student', 'Lawyer', 'Admin'];
    if (!role || !allowedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ROLE',
          message: `Invalid role specified. Allowed values: ${allowedRoles.join(', ')}`,
        },
      });
    }

    // Prevent self-demotion if this is the only active Admin
    if (userId === req.user._id.toString() && role !== 'Admin') {
      const otherAdminsCount = await User.countDocuments({
        _id: { $ne: req.user._id },
        role: 'Admin',
        isActive: true,
      });

      if (otherAdminsCount === 0) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'SOLE_ADMIN_DEMOTION_FORBIDDEN',
            message: 'Cannot demote the sole active administrator on the platform.',
          },
        });
      }
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const previousRole = user.role;
    user.role = role;
    await user.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'ADMIN_USER_ROLE_CHANGE',
      resourceType: 'user',
      resourceId: user._id.toString(),
      metadata: { targetEmail: user.email, previousRole, newRole: role },
    });

    return res.status(200).json({
      success: true,
      data: {
        user: user.toSafeObject(),
      },
      message: `User role successfully updated from '${previousRole}' to '${role}'`,
    });
  } catch (error) {
    console.error('[Admin Update Role Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update user role: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/admin/audit-logs
 * List immutable platform audit trail
 */
export const listAuditLogs = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const skip = (page - 1) * limit;

    const { action, userId } = req.query;
    const filter = {};

    if (action) filter.action = action;
    if (userId) filter.userId = userId;

    const [total, logs] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'fullName email role'),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        logs,
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      message: 'Audit logs retrieved successfully',
    });
  } catch (error) {
    console.error('[Admin List Logs Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve audit logs: ' + error.message },
    });
  }
};
