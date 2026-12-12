import { getDocumentProxy } from 'unpdf';
import type {
  DocumentTextExtractor,
  ExtractionSession,
  ExtractionSource,
} from '../../shared/types/extraction';
import type { DocumentFormat } from '../../shared/types/library';

/**
 * Text extraction adapters.
 *
 * - PDF: the text layer of each page, read on demand from one open document.
 * - TXT: the decoded UTF-8 content as a single page.
 * - PNG/JPEG: no text layer. The page is reported empty so the pipeline can
 *   ask the OCR engine for it.
 *
 * Per-page reads keep a large PDF from being copied into memory page by page.
 */

export class UnsupportedFormatError extends Error {
  readonly code = 'unsupported_format';

  constructor(format: string) {
    super(`No text extractor supports the ${format.toUpperCase()} format.`);
    this.name = 'UnsupportedFormatError';
  }
}

export class ExtractionFailedError extends Error {
  readonly code = 'extraction_failed';

  constructor(message: string) {
    super(message);
    this.name = 'ExtractionFailedError';
  }
}

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
}

interface PdfPageLike {
  getTextContent(): Promise<{ items: unknown[] }>;
}

interface PdfDocumentLike {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageLike>;
  destroy?: () => Promise<void>;
  cleanup?: () => Promise<void>;
}

const pdfExtractor: DocumentTextExtractor = {
  id: 'pdf-text-layer',
  supports(format: DocumentFormat) {
    return format === 'pdf';
  },
  async open(source: ExtractionSource): Promise<ExtractionSession> {
    let document: PdfDocumentLike;
    try {
      document = (await getDocumentProxy(source.bytes)) as unknown as PdfDocumentLike;
    } catch (error) {
      throw new ExtractionFailedError(
        error instanceof Error && error.message
          ? `The PDF could not be opened: ${error.message.slice(0, 200)}`
          : 'The PDF could not be opened.',
      );
    }

    return {
      pageCount: document.numPages,
      async extractPage(pageNumber: number): Promise<string> {
        if (pageNumber < 1 || pageNumber > document.numPages) return '';
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        return joinTextItems(content.items);
      },
      async close(): Promise<void> {
        // unpdf versions differ: release with whichever handle exists.
        if (typeof document.destroy === 'function') await document.destroy();
        else if (typeof document.cleanup === 'function') await document.cleanup();
      },
    };
  },
};

/** Join PDF text items in reading order. `hasEOL` starts a new line. */
export function joinTextItems(items: readonly unknown[]): string {
  let text = '';
  for (const item of items) {
    const typed = item as TextItemLike;
    if (typeof typed.str !== 'string') continue;
    text += typed.str;
    if (typed.hasEOL) text += '\n';
    else if (typed.str.length > 0) text += ' ';
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
}

const textExtractor: DocumentTextExtractor = {
  id: 'plain-text',
  supports(format: DocumentFormat) {
    return format === 'txt';
  },
  async open(source: ExtractionSource): Promise<ExtractionSession> {
    let content: string;
    try {
      content = new TextDecoder('utf-8').decode(source.bytes);
    } catch {
      throw new ExtractionFailedError('The text file is not valid UTF-8.');
    }
    return {
      pageCount: 1,
      async extractPage() {
        return content.trim();
      },
      async close() {
        // Nothing to release.
      },
    };
  },
};

const imageExtractor: DocumentTextExtractor = {
  id: 'image-placeholder',
  supports(format: DocumentFormat) {
    return format === 'png' || format === 'jpg';
  },
  async open(): Promise<ExtractionSession> {
    return {
      pageCount: 1,
      async extractPage() {
        return '';
      },
      async close() {
        // Nothing to release.
      },
    };
  },
};

export function createDefaultExtractors(): DocumentTextExtractor[] {
  return [pdfExtractor, textExtractor, imageExtractor];
}

export function findDefaultExtractor(
  format: DocumentFormat,
  extractors: readonly DocumentTextExtractor[] = createDefaultExtractors(),
): DocumentTextExtractor | null {
  const extractor = extractors.find((candidate) => candidate.supports(format));
  return extractor ?? null;
}
