import { LIBRARY_LIMITS } from '../../shared/constants/library';
import type {
  DocumentTextExtractor,
  ExtractionSession,
  ExtractionSource,
  OcrEngine,
} from '../../shared/types/extraction';
import type {
  DocumentStatus,
  ExtractionMethod,
  PageStatus,
  SectionStatus,
} from '../../shared/types/library';
import {
  deriveDocumentStatus,
  deriveSectionStatus,
  planSections,
  progressPercent,
  resolvePageRange,
  summarizePages,
  type PageRange,
  type PageState,
  type PageSummary,
} from './chunking';

/**
 * Document processing pipeline.
 *
 * The pipeline is deterministic: it moves text from the file into page rows. It
 * does not summarise and it does not call an AI provider. A page with no text
 * layer is sent to the OCR engine; when no engine is configured the page is
 * marked failed with `ocr_unavailable`, never with guessed text.
 *
 * Every write is an upsert keyed by page number or section index, so a retry
 * cannot duplicate a page.
 */

export interface DocumentProgressPatch {
  status?: DocumentStatus;
  pageCount?: number | null;
  pagesTotal?: number | null;
  pagesProcessed?: number;
  progressPercent?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  processingStartedAt?: string | null;
  processingFinishedAt?: string | null;
}

export interface SectionPatch {
  status: SectionStatus;
  /** Add this many attempts to the stored counter. */
  attemptsIncrement?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface ExtractedPage {
  pageNumber: number;
  textContent: string;
  charCount: number;
  extractionMethod: ExtractionMethod;
  confidence: number | null;
  needsReview: boolean;
  status: PageStatus;
  errorCode: string | null;
  errorMessage: string | null;
  sectionIndex: number | null;
}

export interface PipelineStore {
  updateDocument(patch: DocumentProgressPatch): Promise<void>;
  /** Create the sections that do not exist yet. Existing rows are kept. */
  saveSections(ranges: readonly PageRange[]): Promise<void>;
  updateSection(sectionIndex: number, patch: SectionPatch): Promise<void>;
  /** Upsert on (document, page number). */
  savePage(page: ExtractedPage): Promise<void>;
  listPageStates(): Promise<PageState[]>;
}

export interface ProcessDocumentInput {
  store: PipelineStore;
  source: ExtractionSource;
  session: ExtractionSession;
  ocr: OcrEngine;
  pageStart?: number | null;
  pageEnd?: number | null;
  /** Retry only these pages. A page that is not in this list is untouched. */
  onlyFailedPages?: readonly number[] | null;
  chunkSize?: number;
  now?: () => Date;
  onProgress?: (summary: PageSummary) => void | Promise<void>;
}

export interface ProcessResult {
  status: DocumentStatus;
  pageCount: number;
  summary: PageSummary;
  sections: { index: number; status: SectionStatus }[];
}

function errorCodeOf(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return 'unknown';
}

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.slice(0, 300);
  }
  return fallback;
}

function boundedText(text: string): { textContent: string; charCount: number } {
  const trimmed = text.replace(/\r\n/g, '\n');
  const textContent =
    trimmed.length > LIBRARY_LIMITS.pageTextMaxLength
      ? trimmed.slice(0, LIBRARY_LIMITS.pageTextMaxLength)
      : trimmed;
  return { textContent, charCount: textContent.length };
}

function ocrNeedsReview(confidence: number | null): boolean {
  return confidence === null || confidence < LIBRARY_LIMITS.ocrConfidenceReviewThreshold;
}

export async function processDocument(input: ProcessDocumentInput): Promise<ProcessResult> {
  const { store, source, session, ocr } = input;
  const now = input.now ?? (() => new Date());
  const chunkSize = input.chunkSize ?? LIBRARY_LIMITS.sectionPageCount;

  const pageCount = session.pageCount;
  const range = resolvePageRange(pageCount, input.pageStart, input.pageEnd);
  const onlyFailed = input.onlyFailedPages ?? null;

  const previousStates = await store.listPageStates();
  const states = new Map<number, PageStatus>(
    previousStates.map((page) => [page.pageNumber, page.status]),
  );

  await store.updateDocument({
    status: 'processing',
    pageCount,
    pagesTotal: pageCount,
    progressPercent: progressPercent(
      [...states.values()].filter((status) => status === 'extracted').length,
      pageCount,
    ),
    errorCode: null,
    errorMessage: null,
    processingStartedAt: now().toISOString(),
    processingFinishedAt: null,
  });

  const allSections = planSections(pageCount, range.start, range.end, chunkSize);
  await store.saveSections(allSections);

  const resultSections: { index: number; status: SectionStatus }[] = [];

  for (const section of allSections) {
    const pagesInSection = pageNumbersIn(section);
    const targets = onlyFailed
      ? pagesInSection.filter((pageNumber) => onlyFailed.includes(pageNumber))
      : pagesInSection;

    if (targets.length === 0) {
      const sectionStates = pagesInSection.map((pageNumber) => ({
        pageNumber,
        status: states.get(pageNumber) ?? 'pending',
      }));
      resultSections.push({ index: section.index, status: deriveSectionStatus(sectionStates) });
      continue;
    }

    await store.updateSection(section.index, {
      status: 'processing',
      startedAt: now().toISOString(),
    });

    let sectionFailed = false;
    let firstError: string | null = null;

    for (const pageNumber of targets) {
      const page = await extractOnePage({
        pageNumber,
        sectionIndex: section.index,
        source,
        session,
        ocr,
      });
      await store.savePage(page);
      states.set(pageNumber, page.status);
      if (page.status === 'failed') {
        sectionFailed = true;
        firstError ??= page.errorMessage;
      }
    }

    const sectionStates = pagesInSection.map((pageNumber) => ({
      pageNumber,
      status: states.get(pageNumber) ?? 'pending',
    }));
    const sectionStatus = deriveSectionStatus(sectionStates);
    await store.updateSection(section.index, {
      status: sectionStatus,
      attemptsIncrement: 1,
      errorCode: sectionStatus === 'failed' ? 'section_failed' : null,
      errorMessage: sectionStatus === 'failed' ? (firstError ?? 'One or more pages failed.') : null,
      completedAt: now().toISOString(),
    });
    resultSections.push({ index: section.index, status: sectionStatus });

    const summary = summarizePages(
      [...states.entries()].map(([pageNumber, status]) => ({ pageNumber, status })),
    );
    await store.updateDocument({
      status: 'processing',
      pagesProcessed: summary.extracted,
      progressPercent: progressPercent(summary.extracted, pageCount),
    });
    await input.onProgress?.(summary);

    // A section failure is local: the next section still runs.
    if (sectionFailed && firstError) continue;
  }

  const finalSummary = summarizePages(
    [...states.entries()].map(([pageNumber, status]) => ({ pageNumber, status })),
  );
  const status = deriveDocumentStatus(finalSummary);
  const message =
    status === 'failed'
      ? 'No page could be extracted. Check the file and retry.'
      : status === 'partially_processed'
        ? `${finalSummary.failed} page(s) need attention. Retry them after fixing the cause.`
        : null;

  await store.updateDocument({
    status,
    pagesProcessed: finalSummary.extracted,
    progressPercent: progressPercent(finalSummary.extracted, pageCount),
    errorCode: status === 'completed' ? null : 'processing_incomplete',
    errorMessage: message,
    processingFinishedAt: now().toISOString(),
  });

  return { status, pageCount, summary: finalSummary, sections: resultSections };
}

function pageNumbersIn(section: PageRange): number[] {
  const pages: number[] = [];
  for (let page = section.pageStart; page <= section.pageEnd; page += 1) pages.push(page);
  return pages;
}

async function extractOnePage(options: {
  pageNumber: number;
  sectionIndex: number;
  source: ExtractionSource;
  session: ExtractionSession;
  ocr: OcrEngine;
}): Promise<ExtractedPage> {
  const { pageNumber, sectionIndex, source, session, ocr } = options;

  let text = '';
  let extractionError: unknown = null;
  try {
    text = await session.extractPage(pageNumber);
  } catch (error) {
    extractionError = error;
  }

  if (extractionError) {
    return {
      pageNumber,
      textContent: '',
      charCount: 0,
      extractionMethod: 'none',
      confidence: null,
      needsReview: true,
      status: 'failed',
      errorCode: 'extraction_failed',
      errorMessage: messageOf(extractionError, 'The text of this page could not be read.'),
      sectionIndex,
    };
  }

  const bounded = boundedText(text);
  if (bounded.charCount > 0) {
    return {
      pageNumber,
      ...bounded,
      extractionMethod: 'text_layer',
      confidence: null,
      needsReview: false,
      status: 'extracted',
      errorCode: null,
      errorMessage: null,
      sectionIndex,
    };
  }

  // No text layer. An image, or a scanned page, needs OCR.
  if (!ocr.isAvailable()) {
    return {
      pageNumber,
      textContent: '',
      charCount: 0,
      extractionMethod: 'none',
      confidence: null,
      needsReview: true,
      status: 'failed',
      errorCode: 'ocr_unavailable',
      errorMessage:
        'This page has no text layer and needs OCR. No OCR engine is configured, so no text was produced.',
      sectionIndex,
    };
  }

  try {
    const result = await ocr.extractText({
      bytes: source.bytes,
      mimeType: source.mimeType,
      pageNumber,
    });
    const ocrText = boundedText(result.text);
    if (ocrText.charCount === 0) {
      return {
        pageNumber,
        textContent: '',
        charCount: 0,
        extractionMethod: 'ocr',
        confidence: result.confidence,
        needsReview: true,
        status: 'failed',
        errorCode: 'ocr_empty',
        errorMessage: 'The OCR engine found no text on this page.',
        sectionIndex,
      };
    }
    return {
      pageNumber,
      ...ocrText,
      extractionMethod: 'ocr',
      confidence: result.confidence,
      needsReview: ocrNeedsReview(result.confidence),
      status: 'extracted',
      errorCode: null,
      errorMessage: null,
      sectionIndex,
    };
  } catch (error) {
    const unavailable = errorCodeOf(error) === 'ocr_unavailable';
    return {
      pageNumber,
      textContent: '',
      charCount: 0,
      extractionMethod: 'none',
      confidence: null,
      needsReview: true,
      status: 'failed',
      errorCode: unavailable ? 'ocr_unavailable' : 'ocr_failed',
      errorMessage: messageOf(
        error,
        unavailable
          ? 'This page needs OCR, but no OCR engine is configured.'
          : 'The OCR engine failed for this page.',
      ),
      sectionIndex,
    };
  }
}

/** Pick the extractor that supports the format, or null. */
export function findExtractor(
  extractors: readonly DocumentTextExtractor[],
  format: ExtractionSource['format'],
): DocumentTextExtractor | null {
  return extractors.find((extractor) => extractor.supports(format)) ?? null;
}
