import { describe, expect, it } from 'vitest';
import { processDocument } from '@modules/notes-intelligence/pipeline';
import type {
  DocumentProgressPatch,
  ExtractedPage,
  PipelineStore,
  SectionPatch,
} from '@modules/notes-intelligence/pipeline';
import type { ExtractionSession, ExtractionSource, OcrEngine } from '@shared/types/extraction';
import { PAGE_STATUSES, SECTION_STATUSES } from '@shared/constants/library';
import type { PageStatus, SectionStatus } from '@shared/types/library';

/** In-memory store: page number is unique, so a re-run cannot duplicate a page. */
function createMemoryStore() {
  const pages = new Map<number, ExtractedPage>();
  const sections = new Map<number, { status: SectionStatus; attempts: number; pageStart: number; pageEnd: number }>();
  const documentPatches: DocumentProgressPatch[] = [];

  const store: PipelineStore = {
    async updateDocument(patch) {
      documentPatches.push(patch);
    },
    async saveSections(ranges) {
      for (const range of ranges) {
        if (!sections.has(range.index)) {
          sections.set(range.index, {
            status: 'pending',
            attempts: 0,
            pageStart: range.pageStart,
            pageEnd: range.pageEnd,
          });
        }
      }
    },
    async updateSection(index, patch: SectionPatch) {
      const current = sections.get(index);
      if (!current) return;
      current.status = patch.status;
      if (patch.attemptsIncrement) current.attempts += patch.attemptsIncrement;
    },
    async savePage(page) {
      pages.set(page.pageNumber, page);
    },
    async listPageStates() {
      return [...pages.entries()].map(([pageNumber, page]) => ({
        pageNumber,
        status: page.status as PageStatus,
      }));
    },
  };

  return { store, pages, sections, documentPatches };
}

function sessionOf(texts: string[], failingPages: number[] = []): ExtractionSession {
  return {
    pageCount: texts.length,
    async extractPage(pageNumber: number) {
      if (failingPages.includes(pageNumber)) throw new Error('Page stream is corrupt.');
      return texts[pageNumber - 1] ?? '';
    },
    async close() {},
  };
}

const noOcr: OcrEngine = {
  id: 'none',
  isAvailable: () => false,
  async extractText() {
    throw Object.assign(new Error('No OCR engine is configured.'), { code: 'ocr_unavailable' });
  },
};

const workingOcr: OcrEngine = {
  id: 'fake',
  isAvailable: () => true,
  async extractText(request) {
    return { text: `OCR text of page ${request.pageNumber}`, confidence: 0.9, engine: 'fake' };
  },
};

const lowConfidenceOcr: OcrEngine = {
  id: 'fake-low',
  isAvailable: () => true,
  async extractText() {
    return { text: 'अस्पष्ट पाठ', confidence: 0.4, engine: 'fake-low' };
  },
};

const pdfSource: ExtractionSource = {
  bytes: new Uint8Array([1, 2, 3]),
  mimeType: 'application/pdf',
  fileName: 'book.pdf',
  format: 'pdf',
};

describe('document processing pipeline', () => {
  it('extracts every page and completes the document', async () => {
    const { store, pages, sections } = createMemoryStore();
    const result = await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(['Chapter 1', 'Body text', 'Chapter 2']),
      ocr: noOcr,
      chunkSize: 2,
    });

    expect(result.status).toBe('completed');
    expect(result.summary.extracted).toBe(3);
    expect(pages.size).toBe(3);
    expect(pages.get(2)?.textContent).toBe('Body text');
    expect(sections.get(0)?.status).toBe('completed');
    expect(sections.get(1)?.status).toBe('completed');
    expect([...pages.values()].every((page) => page.extractionMethod === 'text_layer')).toBe(true);
  });

  it('keeps a page number on every page and marks an image-only page as needing OCR', async () => {
    const { store, pages } = createMemoryStore();
    const result = await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(['Text page', '', 'More text']),
      ocr: noOcr,
    });

    expect(result.status).toBe('partially_processed');
    expect(pages.get(2)).toMatchObject({
      pageNumber: 2,
      status: 'failed',
      errorCode: 'ocr_unavailable',
      textContent: '',
      needsReview: true,
    });
    expect(pages.get(1)?.status).toBe('extracted');
    expect(pages.get(3)?.status).toBe('extracted');
  });

  it('flags low-confidence OCR text as needing review', async () => {
    const { pages } = await runImage(lowConfidenceOcr);
    const page = pages.get(1);
    expect(page?.extractionMethod).toBe('ocr');
    expect(page?.status).toBe('extracted');
    expect(page?.needsReview).toBe(true);
  });

  it('offers an OCR route when an engine is available', async () => {
    const { pages } = await runImage(workingOcr);
    const page = pages.get(1);
    expect(page?.extractionMethod).toBe('ocr');
    expect(page?.needsReview).toBe(false);
    expect(page?.confidence).toBe(0.9);
  });

  it('splits a large document into sections and reports progress per section', async () => {
    const { store, sections, documentPatches } = createMemoryStore();
    const texts = Array.from({ length: 25 }, (_, index) => `Page ${index + 1} text`);
    const progress: number[] = [];

    const result = await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(texts),
      ocr: noOcr,
      chunkSize: 10,
      onProgress: (summary) => {
        progress.push(summary.extracted);
      },
    });

    expect(result.sections).toHaveLength(3);
    expect(sections.size).toBe(3);
    expect(progress).toEqual([10, 20, 25]);
    expect(documentPatches.at(-1)?.progressPercent).toBe(100);
  });

  it('retries only the failed page and ends with no duplicate page row', async () => {
    const { store, pages } = createMemoryStore();
    const texts = ['One', '', 'Three'];

    const first = await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(texts),
      ocr: noOcr,
    });
    expect(first.status).toBe('partially_processed');
    expect(pages.size).toBe(3);

    const second = await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(texts),
      ocr: workingOcr,
      onlyFailedPages: [2],
    });

    expect(second.status).toBe('completed');
    expect(pages.size).toBe(3);
    expect(pages.get(2)?.extractionMethod).toBe('ocr');
    expect(pages.get(1)?.extractionMethod).toBe('text_layer');
  });

  it('keeps processing after one page fails, and records the section failure', async () => {
    const { store, pages, sections } = createMemoryStore();
    const result = await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(['One', 'Two', 'Three'], [2]),
      ocr: noOcr,
      chunkSize: 1,
    });

    expect(result.status).toBe('partially_processed');
    expect(pages.get(2)?.errorCode).toBe('extraction_failed');
    expect(sections.get(0)?.status).toBe('completed');
    expect(sections.get(1)?.status).toBe('failed');
    expect(sections.get(2)?.status).toBe('completed');
  });

  it('is idempotent: a second full run does not add a page', async () => {
    const { store, pages } = createMemoryStore();
    const run = () =>
      processDocument({
        store,
        source: pdfSource,
        session: sessionOf(['One', 'Two']),
        ocr: noOcr,
      });

    await run();
    await run();
    expect(pages.size).toBe(2);
  });

  it('uses only the requested page range', async () => {
    const { store, pages } = createMemoryStore();
    await processDocument({
      store,
      source: pdfSource,
      session: sessionOf(['One', 'Two', 'Three', 'Four']),
      ocr: noOcr,
      pageStart: 2,
      pageEnd: 3,
    });
    expect([...pages.keys()]).toEqual([2, 3]);
  });

  it('uses a stable set of page and section states', () => {
    expect(PAGE_STATUSES).toContain('failed');
    expect(SECTION_STATUSES).toContain('completed');
  });
});

async function runImage(ocr: OcrEngine) {
  const run = createMemoryStore();
  const source: ExtractionSource = {
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    mimeType: 'image/png',
    fileName: 'scan.png',
    format: 'png',
  };
  const session: ExtractionSession = {
    pageCount: 1,
    async extractPage() {
      return '';
    },
    async close() {},
  };

  await processDocument({ store: run.store, source, session, ocr });
  return { pages: run.pages };
}
