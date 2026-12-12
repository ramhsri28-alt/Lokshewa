import { DOCUMENT_FORMATS, LIBRARY_LIMITS } from '../../shared/constants/library';
import type { DocumentFormat } from '../../shared/types/library';

/**
 * Upload validation.
 *
 * The browser declares a name and a type. Neither is trusted: the format is
 * read from the file bytes, and the name must match. Limits come from
 * `LIBRARY_LIMITS`, which mirrors the storage provider's free tier.
 */

export interface UploadCandidate {
  fileName: string;
  declaredMimeType?: string | null;
  size: number;
  bytes?: Uint8Array;
}

export type UploadFailureCode =
  | 'empty_file'
  | 'file_too_large'
  | 'unsupported_format'
  | 'content_mismatch';

export type UploadValidation =
  | {
      ok: true;
      format: DocumentFormat;
      mimeType: string;
      fileName: string;
      size: number;
    }
  | { ok: false; code: UploadFailureCode; message: string };

export const MIME_BY_FORMAT: Record<DocumentFormat, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  txt: 'text/plain',
};

const EXTENSIONS_BY_FORMAT: Record<DocumentFormat, readonly string[]> = {
  pdf: ['pdf'],
  png: ['png'],
  jpg: ['jpg', 'jpeg'],
  txt: ['txt'],
};

/** The format read from the first bytes, or null when it is not supported. */
export function detectFormatFromSignature(bytes: Uint8Array | undefined): DocumentFormat | null {
  if (!bytes || bytes.length === 0) return null;

  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }

  if (looksLikePlainText(bytes)) return 'txt';

  return null;
}

/**
 * Plain text has no NUL byte, decodes as UTF-8 and is mostly printable.
 * This keeps a random binary file from being accepted as a text document.
 */
function looksLikePlainText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  const sample = bytes.subarray(0, 4096);
  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(sample);
  } catch {
    return false;
  }
  if (decoded.trim().length === 0) return false;
  let printable = 0;
  for (const char of decoded) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 9 || code === 10 || code === 13 || code >= 32) printable += 1;
  }
  return printable / decoded.length >= 0.95;
}

/** Last path segment, with any character that is unsafe in a storage key removed. */
export function sanitizeFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, '_').trim();
  return (cleaned || 'document').slice(0, 200);
}

export function fileExtension(fileName: string): string {
  const base = sanitizeFileName(fileName);
  const index = base.lastIndexOf('.');
  return index === -1 ? '' : base.slice(index + 1).toLowerCase();
}

/** True when the extension belongs to the detected format. */
export function extensionMatchesFormat(fileName: string, format: DocumentFormat): boolean {
  return EXTENSIONS_BY_FORMAT[format].includes(fileExtension(fileName));
}

export function isSupportedFormat(value: string): value is DocumentFormat {
  return (DOCUMENT_FORMATS as readonly string[]).includes(value);
}

export function validateUpload(
  candidate: UploadCandidate,
  limits: { fileSizeMaxBytes: number } = LIBRARY_LIMITS,
): UploadValidation {
  const fileName = sanitizeFileName(candidate.fileName);
  const byteLength = candidate.bytes?.length ?? candidate.size;

  if (byteLength === 0) {
    return { ok: false, code: 'empty_file', message: 'The file is empty.' };
  }
  if (candidate.size > limits.fileSizeMaxBytes || byteLength > limits.fileSizeMaxBytes) {
    return {
      ok: false,
      code: 'file_too_large',
      message: `The file is larger than ${Math.floor(limits.fileSizeMaxBytes / (1024 * 1024))} MB.`,
    };
  }

  const format = detectFormatFromSignature(candidate.bytes);
  if (!format) {
    return {
      ok: false,
      code: 'unsupported_format',
      message: 'This file type is not supported. Use PDF, PNG, JPEG or TXT.',
    };
  }
  if (!extensionMatchesFormat(fileName, format)) {
    return {
      ok: false,
      code: 'content_mismatch',
      message: `The file content is ${format.toUpperCase()}, but the file name extension does not match.`,
    };
  }

  const declared = (candidate.declaredMimeType ?? '').trim().toLowerCase();
  if (
    declared &&
    declared !== 'application/octet-stream' &&
    declared !== MIME_BY_FORMAT[format]
  ) {
    return {
      ok: false,
      code: 'content_mismatch',
      message: `The file content is ${format.toUpperCase()}, but the declared type does not match.`,
    };
  }

  return { ok: true, format, mimeType: MIME_BY_FORMAT[format], fileName, size: byteLength };
}

/**
 * Storage key for one document: `<userId>/<documentId>.<extension>`.
 * Both identifiers must be UUIDs, so no user-supplied text reaches the path.
 */
export function buildStoragePath(
  userId: string,
  documentId: string,
  format: DocumentFormat,
): string {
  if (!isUuid(userId) || !isUuid(documentId)) {
    throw new Error('A storage path needs a user id and a document id.');
  }
  return `${userId}/${documentId}.${format}`;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
