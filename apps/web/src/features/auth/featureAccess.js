export const CANONICAL_ROLES = Object.freeze([
  'Citizen',
  'Law Student',
  'Lawyer',
  'Admin',
]);

const ALL_ROLES = CANONICAL_ROLES;

export const FEATURE_ROLES = Object.freeze({
  dashboard: ALL_ROLES,
  profile: ALL_ROLES,
  askLegalAI: ALL_ROLES,
  caseResearch: ALL_ROLES,
  documentAnalysis: Object.freeze(['Law Student', 'Lawyer', 'Admin']),
  caseWorkspace: Object.freeze(['Law Student', 'Lawyer', 'Admin']),
  voiceToVoice: ALL_ROLES,
  citizenHelp: Object.freeze(['Citizen', 'Lawyer', 'Admin']),
  virtualCourtroom: Object.freeze(['Law Student', 'Lawyer', 'Admin']),
  legalDrafting: Object.freeze(['Law Student', 'Lawyer', 'Admin']),
  lawAcademy: Object.freeze(['Law Student', 'Admin']),
  adminDashboard: Object.freeze(['Admin']),
});

export const PREVIEW_FEATURES = Object.freeze([
  'citizenHelp',
  'virtualCourtroom',
  'legalDrafting',
  'lawAcademy',
]);

export const canAccessFeature = (role, feature) => {
  const allowedRoles = FEATURE_ROLES[feature];
  return Array.isArray(allowedRoles) && allowedRoles.includes(role);
};

export const isPreviewFeature = (feature) => PREVIEW_FEATURES.includes(feature);
