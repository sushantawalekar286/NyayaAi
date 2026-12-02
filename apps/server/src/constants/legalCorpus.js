/**
 * Phase 20 Dual Legal Corpus Identities, License Statuses & Server-Controlled Context Resolution
 */

export const CORPUS_IDS = {
  ACADEMIC: 'ACADEMIC_NON_COMMERCIAL',
  COMMERCIAL: 'COMMERCIAL_ELIGIBLE',
};

export const VALID_CORPUS_IDS = [CORPUS_IDS.ACADEMIC, CORPUS_IDS.COMMERCIAL];

export const LICENSE_STATUSES = [
  'COMMERCIAL_ALLOWED_VERIFIED',
  'PUBLIC_DOMAIN_VERIFIED',
  'NON_COMMERCIAL_ONLY',
  'REVIEW_REQUIRED',
  'NOT_APPROVED',
];

/**
 * Resolves the authoritative server-side legal corpus deployment context.
 * Never trusts corpus names sent by ordinary frontend users.
 */
export const getServerDeploymentCorpus = () => {
  const raw = String(process.env.NYAYA_DEPLOYMENT_CORPUS || CORPUS_IDS.ACADEMIC)
    .trim()
    .toUpperCase();
  if (raw === CORPUS_IDS.COMMERCIAL || raw === 'COMMERCIAL') {
    return CORPUS_IDS.COMMERCIAL;
  }
  return CORPUS_IDS.ACADEMIC;
};
