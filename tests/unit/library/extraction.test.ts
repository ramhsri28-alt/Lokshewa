import { describe, expect, it } from 'vitest';
import {
  createDefaultExtractors,
  findDefaultExtractor,
  joinTextItems,
} from '@services/documents/text-extractor';
import { createOcrEngineFromEnv, createHttpOcrEngine, disabledOcrEngine, ocrStatus } from '@services/ocr';
import type { ExtractionSource } from '@shared/types/extraction';
import { buildTestPdf, PNG_BYTES } from './fake-library-supabase';

function source(bytes: Uint8Array, format: ExtractionSource['format']): ExtractionSource {
  return { bytes, mimeType: `test/${format}`, fileName: `test.${format}`, format };
}

describe('PDF text extraction', () => {
  it('reads the text layer per page and keeps the page numbers', async () => {
    const pdf = buildTestPdf(['Chapter 1 Introduction', '', 'Chapter 2 Matter']);
    const extractor = findDefaultExtractor('pdf');
    expect(extractor).not.toBeNull();

    const session = await extractor!.open(source(pdf, 'pdf'));
    try {
      expect(session.pageCount).toBe(3);
      expect(await session.extractPage(1)).toContain('Chapter 1 Introduction');
      expect(await session.extractPage(2)).toBe('');
      expect(await session.extractPage(3)).toContain('Chapter 2 Matter');
    } finally {
      await session.close();
    }
  });

  it('returns an empty string for a page number outside the document', async () => {
    const session = await findDefaultExtractor('pdf')!.open(source(buildTestPdf(['Only page']), 'pdf'));
    try {
      expect(await session.extractPage(0)).toBe('');
      expect(await session.extractPage(9)).toBe('');
    } finally {
      await session.close();
    }
  });

  it('reports a broken PDF instead of returning empty text', async () => {
    const extractor = findDefaultExtractor('pdf')!;
    await expect(
      extractor.open(source(new TextEncoder().encode('%PDF-1.4 broken'), 'pdf')),
    ).rejects.toThrow();
  });

  it('joins text items in reading order', () => {
    expect(
      joinTextItems([
        { str: 'Chapter' },
        { str: '1' },
        { str: '', hasEOL: true },
        { str: 'Body' },
      ]).trim(),
    ).toBe('Chapter 1\nBody');
  });
});

describe('plain text and image sources', () => {
  it('returns the decoded text of a text file as one page', async () => {
    const session = await findDefaultExtractor('txt')!.open(
      source(new TextEncoder().encode('अध्याय १\nपहिलो पृष्ठ'), 'txt'),
    );
    try {
      expect(session.pageCount).toBe(1);
      expect(await session.extractPage(1)).toContain('अध्याय १');
    } finally {
      await session.close();
    }
  });

  it('reports no text layer for an image, so OCR is required', async () => {
    const session = await findDefaultExtractor('png')!.open(source(PNG_BYTES, 'png'));
    try {
      expect(session.pageCount).toBe(1);
      expect(await session.extractPage(1)).toBe('');
    } finally {
      await session.close();
    }
  });

  it('registers an extractor for every supported format', () => {
    const extractors = createDefaultExtractors();
    for (const format of ['pdf', 'png', 'jpg', 'txt'] as const) {
      expect(findDefaultExtractor(format, extractors)).not.toBeNull();
    }
  });
});

describe('OCR adapters', () => {
  it('reports OCR as unavailable by default and never returns guessed text', async () => {
    expect(disabledOcrEngine.isAvailable()).toBe(false);
    await expect(
      disabledOcrEngine.extractText({ bytes: PNG_BYTES, mimeType: 'image/png', pageNumber: 1 }),
    ).rejects.toMatchObject({ code: 'ocr_unavailable' });
    expect(ocrStatus(disabledOcrEngine).available).toBe(false);
    expect(ocrStatus(disabledOcrEngine).message).toContain('No OCR engine is configured');
  });

  it('selects the disabled engine when no OCR configuration exists', () => {
    expect(createOcrEngineFromEnv({}).id).toBe('none');
    expect(createOcrEngineFromEnv({ OCR_ENGINE: 'http' }).isAvailable()).toBe(false);
  });

  it('selects the HTTP engine when a service URL is configured', () => {
    const engine = createOcrEngineFromEnv({
      OCR_ENGINE: 'http',
      OCR_SERVICE_URL: 'http://localhost:8888',
    });
    expect(engine.id).toBe('http');
    expect(engine.isAvailable()).toBe(true);
  });

  it('reads text and confidence from a self-hosted OCR response', async () => {
    const calls: unknown[] = [];
    const engine = createHttpOcrEngine({
      url: 'http://localhost:8888/',
      fetchImpl: (async (input: unknown, init: unknown) => {
        calls.push({ input, init });
        return new Response(JSON.stringify({ text: 'अध्याय १', confidence: 0.62 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as unknown as typeof fetch,
    });

    const result = await engine.extractText({
      bytes: PNG_BYTES,
      mimeType: 'image/png',
      pageNumber: 4,
    });
    expect(result.text).toBe('अध्याय १');
    expect(result.confidence).toBe(0.62);
    expect(calls).toHaveLength(1);
  });

  it('reports a service failure as an OCR error, not as empty text', async () => {
    const engine = createHttpOcrEngine({
      url: 'http://localhost:8888',
      fetchImpl: (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch,
    });
    await expect(
      engine.extractText({ bytes: PNG_BYTES, mimeType: 'image/png', pageNumber: 1 }),
    ).rejects.toMatchObject({ code: 'ocr_failed' });
  });

  it('refuses a PDF page it cannot render, without pretending to read it', async () => {
    const engine = createHttpOcrEngine({
      url: 'http://localhost:8888',
      fetchImpl: (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch,
    });
    await expect(
      engine.extractText({ bytes: PNG_BYTES, mimeType: 'application/pdf', pageNumber: 1 }),
    ).rejects.toMatchObject({ code: 'ocr_unavailable' });
  });
});
