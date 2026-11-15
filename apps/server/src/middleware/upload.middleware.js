import { MAX_FILE_SIZE } from '../utils/fileValidation.js';

/**
 * Lightweight Pure Node.js Multipart & Binary Body Parser Middleware
 * 
 * Zero external npm dependencies.
 * Handles:
 * 1. multipart/form-data (extracting file buffer, filename, mimetype into req.file, and fields into req.body)
 * 2. application/json with base64 encoded file data (fileData, fileBase64)
 * 3. raw binary stream with Content-Type header
 */

/**
 * Helper to parse multipart/form-data stream buffer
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
      // It's a file part
      file = {
        fieldname: fieldName,
        originalname: filename,
        mimetype: contentType,
        buffer: contentBuffer,
        size: contentBuffer.length,
      };
    } else {
      // It's a regular text field
      fields[fieldName] = contentBuffer.toString('utf-8').trim();
    }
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

    req.on('data', (chunk) => {
      totalSize += chunk.length;
      if (totalSize > MAX_FILE_SIZE + 1024 * 1024) { // Allow slight overhead for multipart headers
        req.destroy();
        return res.status(400).json({
          success: false,
          error: { code: 'FILE_TOO_LARGE', message: 'Uploaded multipart file exceeds maximum 25MB limit' },
        });
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const fullBuffer = Buffer.concat(chunks);
        const { fields, file } = parseMultipart(fullBuffer, boundary);
        req.body = { ...req.body, ...fields };
        req.file = file;
        next();
      } catch (err) {
        return res.status(400).json({
          success: false,
          error: { code: 'MULTIPART_PARSE_ERROR', message: 'Failed to parse multipart data: ' + err.message },
        });
      }
    });

    req.on('error', (err) => {
      return res.status(500).json({
        success: false,
        error: { code: 'UPLOAD_STREAM_ERROR', message: 'Error reading upload stream: ' + err.message },
      });
    });

    return;
  }

  // Case B: application/json with Base64 payload
  if (contentType.toLowerCase().startsWith('application/json')) {
    // Already parsed by express.json() if in body, but let's check for base64 file data
    if (req.body && (req.body.fileData || req.body.fileBase64 || req.body.contentBase64)) {
      const base64Str = req.body.fileData || req.body.fileBase64 || req.body.contentBase64;
      try {
        // Strip data:mime/type;base64, prefix if present
        const cleanBase64 = base64Str.replace(/^data:[^;]+;base64,/, '');
        const fileBuffer = Buffer.from(cleanBase64, 'base64');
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

    req.on('data', (chunk) => {
      totalSize += chunk.length;
      if (totalSize > MAX_FILE_SIZE) {
        req.destroy();
        return res.status(400).json({
          success: false,
          error: { code: 'FILE_TOO_LARGE', message: 'Uploaded binary exceeds maximum 25MB limit' },
        });
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const fileBuffer = Buffer.concat(chunks);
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
      return res.status(500).json({
        success: false,
        error: { code: 'UPLOAD_STREAM_ERROR', message: err.message },
      });
    });

    return;
  }

  // Default: pass through
  next();
};

export default documentUploadMiddleware;
