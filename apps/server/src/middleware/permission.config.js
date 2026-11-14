/**
 * NyayaAI RBAC Permissions Configuration
 *
 * Maps system roles to granular functional permissions.
 * Supports canonical schema roles: 'Citizen', 'Law Student', 'Lawyer', 'Admin'
 */

const CITIZEN_PERMISSIONS = [
  'view_own_profile',
  'manage_own_cases',
  'use_legal_chat',
  'use_citizen_help',
  'manage_own_documents',
];

const STUDENT_PERMISSIONS = [
  ...CITIZEN_PERMISSIONS,
  'use_case_research',
  'use_academy',
  'use_virtual_courtroom',
];

const LAWYER_PERMISSIONS = [
  ...CITIZEN_PERMISSIONS,
  'use_case_research',
  'use_document_analysis',
  'use_case_workspace',
  'use_legal_drafting',
];

const ADMIN_PERMISSIONS = [
  ...CITIZEN_PERMISSIONS,
  'use_case_research',
  'use_academy',
  'use_virtual_courtroom',
  'use_document_analysis',
  'use_case_workspace',
  'use_legal_drafting',
  'manage_users',
  'manage_platform',
  'view_platform_audit_logs',
];

export const ROLE_PERMISSIONS = {
  Citizen: CITIZEN_PERMISSIONS,
  'Law Student': STUDENT_PERMISSIONS,
  Lawyer: LAWYER_PERMISSIONS,
  Admin: ADMIN_PERMISSIONS,

  // Lowercase aliases for convenience
  citizen: CITIZEN_PERMISSIONS,
  student: STUDENT_PERMISSIONS,
  'law student': STUDENT_PERMISSIONS,
  lawyer: LAWYER_PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
};

/**
 * Check if a role possesses a specific permission
 */
export const hasPermission = (role, permission) => {
  if (!role || !permission) return false;
  const permissions = ROLE_PERMISSIONS[role] || [];
  return permissions.includes(permission);
};

export default ROLE_PERMISSIONS;
