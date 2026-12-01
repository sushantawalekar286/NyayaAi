import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

/**
 * NyayaAI Private Object Storage Service Abstraction
 *
 * In accordance with ADR 003 and docs/architecture.md:
 * - Large legal binaries (PDF, DOCX, TXT) reside strictly in private object storage.
 * - MongoDB stores only metadata, SHA-256 digests, and storage keys.
 * - Files are accessed exclusively via authenticated endpoints and short-lived pre-signed URLs.
 * - In local dev/testing, this service persists files to a private local directory outside web root.
 * - In production, this binds to private S3 / MinIO / Cloudflare R2 buckets with identical signatures.
 */

const STORAGE_BUCKET = process.env.STORAGE_BUCKET || 'nyaya-ai-private-storage';
const PRESIGNED_EXPIRY_SECONDS = 15 * 60; // 15 minutes

export const getBaseStorageDir = () => {
  return process.env.PRIVATE_STORAGE_DIR
    ? path.resolve(process.env.PRIVATE_STORAGE_DIR)
    : path.resolve(process.cwd(), 'storage/private');
};

/**
 * Validates and safely resolves a storageKey to an absolute filesystem path within private storage.
 * Prevents any path traversal attempts.
 */
export const resolveStoragePath = (storageKey) => {
  const baseDir = getBaseStorageDir();
  const normalizedKey = path.normalize(storageKey).replace(/^(\.\.[\/\\])+/, '');
  const resolvedPath = path.resolve(baseDir, normalizedKey);

  if (!resolvedPath.startsWith(baseDir)) {
    throw new Error('Security Error: Path traversal attempt detected in storage key');
  }

  return resolvedPath;
};

/**
 * Generate a canonical storage key adhering to the locked layout:
 * user-documents/{userId}/{caseIdOrStandalone}/{documentId}/{randomHex}_{sanitizedFileName}
 */
export const buildStorageKey = ({ userId, caseId, documentId, fileName }) => {
  const sanitizedFileName = (fileName || 'document.pdf')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .substring(0, 100);

  const docId = documentId ? String(documentId) : crypto.randomBytes(8).toString('hex');
  const caseSegment = caseId ? String(caseId) : 'standalone';
  const randomPrefix = crypto.randomBytes(6).toString('hex');

  return `user-documents/${userId}/${caseSegment}/${docId}/${randomPrefix}_${sanitizedFileName}`;
};

/**
 * Persists a file buffer to private storage on the local filesystem.
 */
export const saveFile = async ({ storageKey, buffer }) => {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('saveFile requires a valid binary Buffer');
  }

  const filePath = resolveStoragePath(storageKey);
  const parentDir = path.dirname(filePath);

  await fs.promises.mkdir(parentDir, { recursive: true });
  await fs.promises.writeFile(filePath, buffer);

  return {
    storageKey,
    bytesWritten: buffer.length,
  };
};

/**
 * Reads a file buffer from private storage.
 */
export const readFile = async ({ storageKey }) => {
  const filePath = resolveStoragePath(storageKey);
  return await fs.promises.readFile(filePath);
};

/**
 * Deletes a file from private storage.
 */
export const deleteFile = async ({ storageKey }) => {
  try {
    const filePath = resolveStoragePath(storageKey);
    await fs.promises.unlink(filePath);

    // Clean up parent document directory if left empty
    const parentDir = path.dirname(filePath);
    try {
      const remainingFiles = await fs.promises.readdir(parentDir);
      if (remainingFiles.length === 0) {
        await fs.promises.rmdir(parentDir);
      }
    } catch {
      // Ignore if directory contains other files or already removed
    }

    return true;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return false; // File already absent
    }
    throw err;
  }
};

/**
 * Checks whether a file exists in private storage.
 */
export const fileExists = async ({ storageKey }) => {
  try {
    const filePath = resolveStoragePath(storageKey);
    await fs.promises.access(filePath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
};

/**
 * Generate a simulated or S3 pre-signed upload URL for client-side direct upload
 */
export const generateUploadIntent = ({ userId, caseId, documentId, fileName, mimeType }) => {
  const storageKey = buildStorageKey({ userId, caseId, documentId, fileName });
  const expiresAt = new Date(Date.now() + PRESIGNED_EXPIRY_SECONDS * 1000);
  const uploadToken = crypto.randomBytes(24).toString('hex');

  const uploadUrl = `https://storage.nyaya-ai.internal/${STORAGE_BUCKET}/${storageKey}?token=${uploadToken}&expires=${Math.floor(expiresAt.getTime() / 1000)}`;

  return {
    storageKey,
    uploadUrl,
    expiresAt,
    fields: {
      'Content-Type': mimeType,
      'x-amz-meta-owner': String(userId),
      'x-amz-meta-case': String(caseId || 'standalone'),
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
  getBaseStorageDir,
  resolveStoragePath,
  buildStorageKey,
  saveFile,
  readFile,
  deleteFile,
  fileExists,
  generateUploadIntent,
  generateDownloadUrl,
};
