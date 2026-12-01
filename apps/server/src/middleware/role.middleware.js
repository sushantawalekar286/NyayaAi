import {
  FEATURE_PERMISSIONS,
  hasPermission,
  normalizeRole,
} from './permission.config.js';

/**
 * Role-Based Access Control Middleware
 * @param {string[]} allowedRoles - Array of authorized roles, e.g. ['Admin'], ['Lawyer', 'Admin']
 */
export const roleMiddleware = (allowedRoles = []) => {
  const normalizedAllowed = allowedRoles.map(normalizeRole).filter(Boolean);

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required before checking role permissions.',
        },
      });
    }

    const userRole = normalizeRole(req.user.role);

    if (!userRole || !normalizedAllowed.includes(userRole)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Access denied. Your role '${req.user.role}' is not authorized to access this resource.`,
          requiredRoles: allowedRoles,
        },
      });
    }

    next();
  };
};

/**
 * Granular Permission Enforcement Middleware
 * @param {string} permission - Required permission string, e.g. 'manage_users', 'use_legal_drafting'
 */
export const requirePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required before checking permissions.',
        },
      });
    }

    if (!hasPermission(req.user.role, permission)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'INSUFFICIENT_PERMISSIONS',
          message: `Your role '${req.user.role}' lacks the required '${permission}' permission.`,
        },
      });
    }

    next();
  };
};

export const requireFeaturePermission = (feature) => {
  const isConfiguredFeature = Object.prototype.hasOwnProperty.call(FEATURE_PERMISSIONS, feature);
  const permission = isConfiguredFeature
    ? FEATURE_PERMISSIONS[feature]
    : '__unconfigured_feature__';

  return requirePermission(permission);
};

export default roleMiddleware;
