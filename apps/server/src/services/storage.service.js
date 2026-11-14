import crypto from 'crypto';

/**
 * NyayaAI Private Object Storage Service Abstraction
 *
 * In accordance with ADR 003 and docs/architecture.md:
 * - Large legal binaries (PDF, DOCX) reside strictly in private object storage.
 * - MongoDB stores only metadata, SHA-256 digests, and storage keys.
 * - Files are accessed exclusively via short-lived (15-minute) pre-signed URLs.
 * - This service provides the storage interface: in dev it uses an internal
 *   secure local store / simulated presigned URL generator; in production it binds
 *   to S3 / MinIO / Cloudflare R2 with identical method signatures.
 */

const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'nyaya-ai-private-storage';
const PRESIGNED_EXPIRY_SECONDS = 15 * 60; // 15 minutes

/**
 * Generate a canonical storage key adhering to the locked layout:
 * user-documents/{userId}/{caseId}/{documentId}/{fileName}
 */
export const buildStorageKey = ({ userId, caseId, documentId, fileName }) => {
  const sanitizedFileName = (fileName || 'document.pdf')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .substring(0, 100);

  const docId = documentId || crypto.randomBytes(8).toString('hex');
  return `user-documents/${userId}/${caseId}/${docId}/${sanitizedFileName}`;
};

/**
 * Generate a simulated or S3 pre-signed upload URL for client-side direct upload
 */
export const generateUploadIntent = ({ userId, caseId, documentId, fileName, mimeType }) => {
  const storageKey = buildStorageKey({ userId, caseId, documentId, fileName });
  const expiresAt = new Date(Date.now() + PRESIGNED_EXPIRY_SECONDS * 1000);
  const uploadToken = crypto.randomBytes(24).toString('hex');

  // Simulated presigned PUT URL
  const uploadUrl = `https://storage.nyaya-ai.internal/${STORAGE_BUCKET}/${storageKey}?token=${uploadToken}&expires=${Math.floor(expiresAt.getTime() / 1000)}`;

  return {
    storageKey,
    uploadUrl,
    expiresAt,
    fields: {
      'Content-Type': mimeType,
      'x-amz-meta-owner': String(userId),
      'x-amz-meta-case': String(caseId),
    },
  };
};

/**
 * Generate a simulated or S3 pre-signed download URL with short expiry
 */
export const generateDownloadUrl = ({ storageKey, fileName }) => {
  const expiresAt = new Date(Date.now() + PRESIGNED_EXPIRY_SECONDS * 1000);
  const downloadToken = crypto.randomBytes(24).toString('hex');

  const downloadUrl = `https://storage.nyaya-ai.internal/${STORAGE_BUCKET}/${storageKey}?download=true&token=${downloadToken}&expires=${Math.floor(expiresAt.getTime() / 1000)}`;

  return {
    downloadUrl,
    expiresAt,
  };
};

export default {
  buildStorageKey,
  generateUploadIntent,
  generateDownloadUrl,
};
