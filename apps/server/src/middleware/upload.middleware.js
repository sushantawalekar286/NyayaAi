import { MAX_FILE_SIZE } from '../utils/fileValidation.js';

/**
 * Lightweight Pure Node.js Multipart & Binary Body Parser Middleware
 * 
 * Zero external npm dependencies.
 * Handles:
 * 1. multipart/form-data (extracting single file buffer, filename, mimetype into req.file, and fields into req.body)
 * 2. application/json with base64 encoded file data (fileData, fileBase64)
 * 3. raw binary stream with Content-Type header
 */

/**
 * Helper to parse multipart/form-data stream buffer
 * Strictly enforces:
 * - Exactly one file part named 'file'
 * - Rejection of multiple file parts
 * - Rejection of unexpected file field names
 * - Rejection of multipart payloads without a file part
 * - Preservation of valid text fields (documentCategory, caseId, etc.)
 */
const parseMultipart = (bodyBuffer, boundary) => {
  const boundaryBuffer = Buffer.from(`--${boundary}`);
  const endBoundaryBuffer = Buffer.from(`--${boundary}--`);
  const parts = [];

  let start = 0;
  while (start < bodyBuffer.length) {
    const idx = bodyBuffer.indexOf(boundaryBuffer, start);
    if (idx === -1) break;

    const nextStart = idx + boundaryBuffer.length;
    // Check if end boundary
    if (bodyBuffer.slice(idx, idx + endBoundaryBuffer.length).equals(endBoundaryBuffer)) {
      break;
    }

    // Look for the next boundary to find the slice of this part
    const nextIdx = bodyBuffer.indexOf(boundaryBuffer, nextStart);
    if (nextIdx === -1) break;

    // The part content lies between nextStart and nextIdx (excluding CRLF before next boundary)
    let partBuffer = bodyBuffer.slice(nextStart, nextIdx);
    if (partBuffer.length >= 2 && partBuffer[0] === 0x0d && partBuffer[1] === 0x0a) {
      partBuffer = partBuffer.slice(2);
    }
    if (partBuffer.length >= 2 && partBuffer[partBuffer.length - 2] === 0x0d && partBuffer[partBuffer.length - 1] === 0x0a) {
      partBuffer = partBuffer.slice(0, partBuffer.length - 2);
    }

    parts.push(partBuffer);
    start = nextIdx;
  }

  const fields = {};
  let file = null;
  let fileCount = 0;
  let invalidFileField = null;

  for (const part of parts) {
    const headerEndIdx = part.indexOf('\r\n\r\n');
    if (headerEndIdx === -1) continue;

    const headersStr = part.slice(0, headerEndIdx).toString('utf-8');
    const contentBuffer = part.slice(headerEndIdx + 4);

    // Parse Content-Disposition
    const dispositionMatch = headersStr.match(/content-disposition:\s*form-data;\s*name="([^"]+)"(?:;\s*filename="([^"]*)")?/i);
    if (!dispositionMatch) continue;

    const fieldName = dispositionMatch[1];
    const filename = dispositionMatch[2];

    const contentTypeMatch = headersStr.match(/content-type:\s*([^\r\n;]+)/i);
    const contentType = contentTypeMatch ? contentTypeMatch[1].trim() : 'application/octet-stream';

    if (filename !== undefined) {
      fileCount++;
      if (fieldName !== 'file') {
        invalidFileField = fieldName;
      }
      file = {
        fieldname: fieldName,
        originalname: filename,
        mimetype: contentType,
        buffer: contentBuffer,
        size: contentBuffer.length,
      };
    } else {
      // Regular text field
      fields[fieldName] = contentBuffer.toString('utf-8').trim();
    }
  }

  if (fileCount === 0) {
    const err = new Error("No file part found in multipart request. Exactly one file part named 'file' is required.");
    err.code = 'MISSING_FILE';
    throw err;
  }

  if (invalidFileField) {
    const err = new Error(`Unexpected file field name '${invalidFileField}'. File part must be named 'file'.`);
    err.code = 'INVALID_FILE_FIELD';
    throw err;
  }

  if (fileCount > 1) {
    const err = new Error(`Multiple file parts detected (${fileCount}). Exactly one file part named 'file' is permitted per upload.`);
    err.code = 'MULTIPLE_FILES_REJECTED';
    throw err;
  }

  return { fields, file };
};

/**
 * Express middleware for parsing document upload requests
 */
export const documentUploadMiddleware = (req, res, next) => {
  const contentType = req.headers['content-type'] || '';

  // Case A: multipart/form-data
  if (contentType.toLowerCase().startsWith('multipart/form-data')) {
    const boundaryMatch = contentType.match(/boundary=([^;]+)/i);
    if (!boundaryMatch) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_MULTIPART', message: 'Missing multipart boundary in Content-Type header' },
      });
    }

    const boundary = boundaryMatch[1].trim().replace(/^["']|["']$/g, '');
    const chunks = [];
    let totalSize = 0;
    let isOversized = false;

    const rejectOversized = () => {
      if (isOversized) return;
      isOversized = true;
      chunks.length = 0; // Release memory immediately

      if (!res.headersSent) {
        res.status(413).json({
          success: false,
          error: { code: 'FILE_TOO_LARGE', message: 'Uploaded multipart file exceeds maximum 25MB limit' },
        });
      }

      // Resume request stream to drain remaining incoming data without buffering
      req.resume();
    };

    req.on('data', (chunk) => {
      if (isOversized) return;

      totalSize += chunk.length;
      if (totalSize > MAX_FILE_SIZE + 1024 * 1024) { // Allow slight overhead for multipart headers
        rejectOversized();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (isOversized) return;

      try {
        const fullBuffer = Buffer.concat(chunks);
        chunks.length = 0; // Free chunks array
        const { fields, file } = parseMultipart(fullBuffer, boundary);
        req.body = { ...req.body, ...fields };
        req.file = file;
        next();
      } catch (err) {
        chunks.length = 0;
        const statusCode = 400;
        const errorCode = err.code || 'MULTIPART_PARSE_ERROR';
        return res.status(statusCode).json({
          success: false,
          error: { code: errorCode, message: err.message },
        });
      }
    });

    req.on('error', (err) => {
      chunks.length = 0;
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          error: { code: 'UPLOAD_STREAM_ERROR', message: 'Error reading upload stream: ' + err.message },
        });
      }
    });

    req.on('close', () => {
      if (!req.complete) {
        chunks.length = 0; // Client disconnected prematurely
      }
    });

    return;
  }

  // Case B: application/json with Base64 payload
  if (contentType.toLowerCase().startsWith('application/json')) {
    if (req.body && (req.body.fileData || req.body.fileBase64 || req.body.contentBase64)) {
      const base64Str = req.body.fileData || req.body.fileBase64 || req.body.contentBase64;
      try {
        const cleanBase64 = base64Str.replace(/^data:[^;]+;base64,/, '');
        const fileBuffer = Buffer.from(cleanBase64, 'base64');

        if (fileBuffer.length > MAX_FILE_SIZE) {
          return res.status(413).json({
            success: false,
            error: {
              code: 'FILE_TOO_LARGE',
              message: `File size (${(fileBuffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds maximum allowed limit of ${(MAX_FILE_SIZE / (1024 * 1024)).toFixed(0)} MB.`,
            },
          });
        }

        req.file = {
          fieldname: 'file',
          originalname: req.body.fileName || req.body.filename || 'document.pdf',
          mimetype: req.body.mimeType || 'application/octet-stream',
          buffer: fileBuffer,
          size: fileBuffer.length,
        };
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_BASE64', message: 'Invalid base64 encoding in fileData: ' + err.message },
        });
      }
    }
    return next();
  }

  // Case C: raw binary stream
  const rawMimes = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'text/plain',
    'application/octet-stream',
  ];
  if (rawMimes.includes(contentType.toLowerCase().split(';')[0].trim())) {
    const chunks = [];
    let totalSize = 0;
    let isOversized = false;

    const rejectOversized = () => {
      if (isOversized) return;
      isOversized = true;
      chunks.length = 0;

      if (!res.headersSent) {
        res.status(413).json({
          success: false,
          error: { code: 'FILE_TOO_LARGE', message: 'Uploaded binary exceeds maximum 25MB limit' },
        });
      }
      req.resume();
    };

    req.on('data', (chunk) => {
      if (isOversized) return;

      totalSize += chunk.length;
      if (totalSize > MAX_FILE_SIZE) {
        rejectOversized();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (isOversized) return;

      const fileBuffer = Buffer.concat(chunks);
      chunks.length = 0;
      const filename = req.headers['x-file-name'] || req.query.fileName || 'document.pdf';
      req.file = {
        fieldname: 'file',
        originalname: decodeURIComponent(filename),
        mimetype: contentType.toLowerCase().split(';')[0].trim(),
        buffer: fileBuffer,
        size: fileBuffer.length,
      };
      next();
    });

    req.on('error', (err) => {
      chunks.length = 0;
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          error: { code: 'UPLOAD_STREAM_ERROR', message: err.message },
        });
      }
    });

    req.on('close', () => {
      if (!req.complete) {
        chunks.length = 0;
      }
    });

    return;
  }

  // Default: pass through
  next();
};

export default documentUploadMiddleware;
