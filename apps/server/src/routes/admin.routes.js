import { Router } from 'express';
import {
  listUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
  listAuditLogs,
} from '../controllers/admin.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import {
  requireFeaturePermission,
  roleMiddleware,
} from '../middleware/role.middleware.js';

const router = Router();
const requireUserManagement = requireFeaturePermission('adminUsers');
const requireAuditLogAccess = requireFeaturePermission('adminAuditLogs');

// Strict Admin Gate: Every route requires valid JWT authentication AND 'Admin' role
router.use(authMiddleware);
router.use(roleMiddleware(['Admin']));

// User management endpoints
router.get('/users', requireUserManagement, listUsers);
router.get('/users/:userId', requireUserManagement, getUserById);
router.patch('/users/:userId/status', requireUserManagement, updateUserStatus);
router.put('/users/:userId/status', requireUserManagement, updateUserStatus);
router.patch('/users/:userId/role', requireUserManagement, updateUserRole);

// Audit trail inspection
router.get('/audit-logs', requireAuditLogAccess, listAuditLogs);

export default router;
