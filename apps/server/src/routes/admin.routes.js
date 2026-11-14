import { Router } from 'express';
import {
  listUsers,
  getUserById,
  updateUserStatus,
  updateUserRole,
  listAuditLogs,
} from '../controllers/admin.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { roleMiddleware } from '../middleware/role.middleware.js';

const router = Router();

// Strict Admin Gate: Every route requires valid JWT authentication AND 'Admin' role
router.use(authMiddleware);
router.use(roleMiddleware(['Admin']));

// User management endpoints
router.get('/users', listUsers);
router.get('/users/:userId', getUserById);
router.patch('/users/:userId/status', updateUserStatus);
router.put('/users/:userId/status', updateUserStatus);
router.patch('/users/:userId/role', updateUserRole);

// Audit trail inspection
router.get('/audit-logs', listAuditLogs);

export default router;
