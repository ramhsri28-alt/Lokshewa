import { describe, expect, it } from 'vitest';
import {
  buildStoragePath,
  detectFormatFromSignature,
  extensionMatchesFormat,
  isUuid,
  sanitizeFileName,
  validateUpload,
} from '@modules/notes-intelligence/formats';
import { LIBRARY_LIMITS } from '@shared/constants/library';
import { buildTestPdf, PNG_BYTES } from './fake-library-supabase';

function textBytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

describe('document format validation', () => {
  it('detects a PDF, a PNG and a JPEG from their bytes', () => {
    expect(detectFormatFromSignature(buildTestPdf(['Hello']))).toBe('pdf');
    expect(detectFormatFromSignature(PNG_BYTES)).toBe('png');
    expect(detectFormatFromSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
  });

  it('detects plain text and rejects binary content that is not supported', () => {
    expect(detectFormatFromSignature(textBytes('Chapter 1\nSimple notes.'))).toBe('txt');
    expect(detectFormatFromSignature(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBeNull();
  });

  it('does not trust the file name or the declared type alone', () => {
    const result = validateUpload({
      fileName: 'notes.pdf',
      declaredMimeType: 'application/pdf',
      size: 16,
      bytes: textBytes('not really a pdf'),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('content_mismatch');
  });

  it('accepts a PDF whose name and type match its bytes', () => {
    const bytes = buildTestPdf(['Chapter 1 Introduction']);
    const result = validateUpload({
      fileName: 'Paper 1.pdf',
      declaredMimeType: 'application/pdf',
      size: bytes.length,
      bytes,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.format).toBe('pdf');
      expect(result.mimeType).toBe('application/pdf');
      expect(result.fileName).toBe('Paper 1.pdf');
    }
  });

  it('rejects an empty file and a file above the size limit', () => {
    const empty = validateUpload({ fileName: 'a.txt', size: 0, bytes: new Uint8Array() });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe('empty_file');

    const tooLarge = validateUpload(
      {
        fileName: 'a.txt',
        size: LIBRARY_LIMITS.fileSizeMaxBytes + 1,
        bytes: textBytes('small'),
      },
      { fileSizeMaxBytes: 10 },
    );
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.code).toBe('file_too_large');
  });

  it('rejects a file type outside the supported set', () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const result = validateUpload({ fileName: 'notes.docx', size: zip.length, bytes: zip });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('unsupported_format');
  });

  it('keeps a file name safe and matches the extension', () => {
    expect(sanitizeFileName('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFileName('a b/../c?.pdf')).toBe('c_.pdf');
    expect(extensionMatchesFormat('scan.JPEG', 'jpg')).toBe(true);
    expect(extensionMatchesFormat('scan.png', 'jpg')).toBe(false);
  });

  it('builds a storage path only from identifiers and rejects unsafe ones', () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const documentId = '22222222-2222-2222-2222-222222222222';
    expect(buildStoragePath(userId, documentId, 'pdf')).toBe(`${userId}/${documentId}.pdf`);
    expect(isUuid(userId)).toBe(true);
    expect(() => buildStoragePath('../user', documentId, 'pdf')).toThrow();
    expect(() => buildStoragePath(userId, 'not-a-uuid', 'png')).toThrow();
  });
});
