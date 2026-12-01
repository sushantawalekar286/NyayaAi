/**
 * NyayaAI RBAC policy for canonical schema roles.
 */

const COMMON_PERMISSIONS = Object.freeze([
  'view_own_profile',
  'manage_own_cases',
  'use_legal_chat',
  'manage_own_documents',
]);

const CITIZEN_PERMISSIONS = Object.freeze([
  ...COMMON_PERMISSIONS,
  'use_case_research',
  'use_citizen_help',
]);

const STUDENT_PERMISSIONS = Object.freeze([
  ...COMMON_PERMISSIONS,
  'use_case_research',
  'use_document_analysis',
  'use_case_workspace',
  'use_virtual_courtroom',
  'use_legal_drafting',
  'use_academy',
]);

const LAWYER_PERMISSIONS = Object.freeze([
  ...COMMON_PERMISSIONS,
  'use_case_research',
  'use_document_analysis',
  'use_case_workspace',
  'use_citizen_help',
  'use_virtual_courtroom',
  'use_legal_drafting',
]);

const ADMIN_PERMISSIONS = Object.freeze([
  ...COMMON_PERMISSIONS,
  'use_case_research',
  'use_document_analysis',
  'use_case_workspace',
  'use_citizen_help',
  'use_virtual_courtroom',
  'use_legal_drafting',
  'use_academy',
  'manage_users',
  'manage_platform',
  'view_platform_audit_logs',
]);

export const ROLE_PERMISSIONS = Object.freeze({
  Citizen: CITIZEN_PERMISSIONS,
  'Law Student': STUDENT_PERMISSIONS,
  Lawyer: LAWYER_PERMISSIONS,
  Admin: ADMIN_PERMISSIONS,

  citizen: CITIZEN_PERMISSIONS,
  student: STUDENT_PERMISSIONS,
  'law student': STUDENT_PERMISSIONS,
  lawstudent: STUDENT_PERMISSIONS,
  lawyer: LAWYER_PERMISSIONS,
  advocate: LAWYER_PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
  administrator: ADMIN_PERMISSIONS,
});

export const FEATURE_PERMISSIONS = Object.freeze({
  caseResearch: 'use_case_research',
  documentAnalysis: 'use_document_analysis',
  documentStorage: 'manage_own_documents',
  caseWorkspace: 'use_case_workspace',
  caseSelfService: 'manage_own_cases',
  citizenHelp: 'use_citizen_help',
  virtualCourtroom: 'use_virtual_courtroom',
  legalDrafting: 'use_legal_drafting',
  lawAcademy: 'use_academy',
  adminUsers: 'manage_users',
  adminPlatform: 'manage_platform',
  adminAuditLogs: 'view_platform_audit_logs',
});

const ROLE_ALIASES = Object.freeze({
  citizen: 'Citizen',
  student: 'Law Student',
  lawstudent: 'Law Student',
  'law student': 'Law Student',
  lawyer: 'Lawyer',
  advocate: 'Lawyer',
  admin: 'Admin',
  administrator: 'Admin',
});

export const normalizeRole = (role) => {
  if (typeof role !== 'string') return null;
  const alias = role.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ROLE_ALIASES, alias)
    ? ROLE_ALIASES[alias]
    : null;
};

export const hasPermission = (role, permission) => {
  const canonicalRole = normalizeRole(role);
  if (!canonicalRole || typeof permission !== 'string' || !permission) return false;
  return ROLE_PERMISSIONS[canonicalRole].includes(permission);
};

export default ROLE_PERMISSIONS;
