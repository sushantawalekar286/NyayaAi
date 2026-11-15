import crypto from 'crypto';

/**
 * NyayaAI Document Upload & File Integrity Validation
 * 
 * Enforces:
 * 1. File extension validation (.pdf, .docx, .doc, .txt)
 * 2. Declared MIME-type validation
 * 3. Actual binary file signature / magic-byte verification (rejection of polyglot/renamed executables)
 * 4. Maximum size boundary (configurable, default 25MB)
 * 5. Rejection of empty or zero-byte files
 * 6. Rejection of executable scripts, PE binaries, ELF, or null-byte corrupted text
 */

export const MAX_FILE_SIZE = parseInt(process.env.MAX_DOCUMENT_SIZE_BYTES, 10) || 26214400; // 25 MB

export const SUPPORTED_EXTENSIONS = ['.pdf', '.docx', '.doc', '.txt'];

export const EXTENSION_MIME_MAP = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.txt': 'text/plain',
};

// Known dangerous binary executable signatures
const EXECUTABLE_SIGNATURES = [
  { name: 'Windows PE Executable / DLL', bytes: [0x4D, 0x5A] }, // MZ
  { name: 'Linux ELF Binary', bytes: [0x7F, 0x45, 0x4C, 0x46] }, // \x7fELF
  { name: 'Java Class / Mach-O Binary', bytes: [0xCA, 0xFE, 0xBA, 0xBE] }, // 0xCAFEBABE
  { name: 'Mach-O 64-bit', bytes: [0xCF, 0xFA, 0xED, 0xFE] },
  { name: 'Shell Script / Shebang', bytes: [0x23, 0x21] }, // #!
];

/**
 * Extracts lowercase file extension from filename.
 */
export const getFileExtension = (filename = '') => {
  const cleanName = filename.trim().toLowerCase();
  const lastDot = cleanName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return cleanName.substring(lastDot);
};

/**
 * Validates a file buffer against declared metadata and binary signatures.
 * Returns { valid: true, sha256Hash, mimeType, detectedType } or { valid: false, code, message }
 */
export const validateFile = ({ buffer, fileName = '', declaredMimeType = '' }) => {
  // 1. Buffer existence and empty check
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      valid: false,
      code: 'EMPTY_FILE',
      message: 'The uploaded file is empty (0 bytes). Legal documents must contain readable content.',
    };
  }

  // 2. Maximum file size check
  if (buffer.length > MAX_FILE_SIZE) {
    return {
      valid: false,
      code: 'FILE_TOO_LARGE',
      message: `File size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds the maximum allowed limit of ${(MAX_FILE_SIZE / (1024 * 1024)).toFixed(0)} MB.`,
    };
  }

  // 3. Filename safety & Path Traversal check
  const sanitizedName = (fileName || '').trim();
  if (!sanitizedName || sanitizedName.length > 255) {
    return {
      valid: false,
      code: 'INVALID_FILENAME',
      message: 'Filename must be between 1 and 255 characters.',
    };
  }
  if (sanitizedName.includes('..') || /[<>:"/\\|?*\x00-\x1F]/.test(sanitizedName)) {
    return {
      valid: false,
      code: 'SUSPICIOUS_FILENAME',
      message: 'Filename contains forbidden characters or illegal path traversal sequences.',
    };
  }

  // 4. File extension validation
  const ext = getFileExtension(sanitizedName);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      code: 'UNSUPPORTED_EXTENSION',
      message: `File extension '${ext || 'none'}' is not supported. Only PDF (.pdf), Word (.docx, .doc), and plain text (.txt) files are permitted.`,
    };
  }

  // 5. Check against executable magic bytes
  for (const sig of EXECUTABLE_SIGNATURES) {
    if (buffer.length >= sig.bytes.length) {
      const match = sig.bytes.every((b, i) => buffer[i] === b);
      if (match) {
        return {
          valid: false,
          code: 'EXECUTABLE_REJECTED',
          message: `File contains forbidden executable binary signature (${sig.name}). Executable files cannot be uploaded to NyayaAI.`,
        };
      }
    }
  }

  // 6. Magic byte inspection per file format
  const expectedMime = EXTENSION_MIME_MAP[ext];
  let detectedType = ext;

  if (ext === '.pdf') {
    // PDF magic bytes: '%PDF-' (0x25, 0x50, 0x44, 0x46, 0x2D)
    const isPdfMagic =
      buffer.length >= 5 &&
      buffer[0] === 0x25 && // %
      buffer[1] === 0x50 && // P
      buffer[2] === 0x44 && // D
      buffer[3] === 0x46 && // F
      buffer[4] === 0x2d;   // -

    if (!isPdfMagic) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: 'File extension is .pdf but binary content does not match canonical PDF magic header (%PDF-). Possible corrupted or renamed file.',
      };
    }
  } else if (ext === '.docx') {
    // DOCX is a zip archive: 'PK\x03\x04' (0x50, 0x4B, 0x03, 0x04)
    const isZipMagic =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;

    if (!isZipMagic) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: 'File extension is .docx but binary content does not match DOCX package signature (PK\\x03\\x04).',
      };
    }

    // Secondary check: DOCX packages must contain Word XML directory or [Content_Types].xml
    const bufferSliceStr = buffer.slice(0, Math.min(buffer.length, 4096)).toString('binary');
    const hasDocxMarkers =
      bufferSliceStr.includes('[Content_Types].xml') ||
      bufferSliceStr.includes('word/') ||
      bufferSliceStr.includes('_rels/');

    if (!hasDocxMarkers) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: 'ZIP package does not contain valid Microsoft Word OpenXML document structures.',
      };
    }
  } else if (ext === '.doc') {
    // Legacy OLE2 compound document signature: 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1
    const isOle2Magic =
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1;

    if (!isOle2Magic) {
      return {
        valid: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: 'File extension is .doc but binary content does not match Microsoft Word OLE2 header.',
      };
    }
  } else if (ext === '.txt') {
    // Plain text: reject if null bytes exist in buffer (indicates binary file)
    const checkLen = Math.min(buffer.length, 8192);
    for (let i = 0; i < checkLen; i++) {
      if (buffer[i] === 0x00) {
        return {
          valid: false,
          code: 'BINARY_DATA_IN_TEXT_FILE',
          message: 'Plain text file (.txt) contains binary null bytes. Only UTF-8/ASCII text is permitted.',
        };
      }
    }
  }

  // 7. MIME type spoofing detection
  if (declaredMimeType) {
    const normDeclared = declaredMimeType.toLowerCase().split(';')[0].trim();
    if (expectedMime && normDeclared !== expectedMime) {
      // Allow general octet-stream only if magic bytes were verified
      if (normDeclared !== 'application/octet-stream') {
        return {
          valid: false,
          code: 'MIME_SPOOFING_DETECTED',
          message: `Declared MIME type '${declaredMimeType}' does not match file extension '${ext}' (expected '${expectedMime}').`,
        };
      }
    }
  }

  // 8. Calculate SHA-256 digest
  const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    valid: true,
    sha256Hash,
    mimeType: expectedMime || declaredMimeType || 'application/octet-stream',
    fileSizeBytes: buffer.length,
    fileName: sanitizedName,
    extension: ext,
  };
};

export default {
  MAX_FILE_SIZE,
  SUPPORTED_EXTENSIONS,
  validateFile,
  getFileExtension,
};
