import { LIBRARY_LIMITS } from '../../shared/constants/library';
import type { DocumentStatus, PageStatus, SectionStatus } from '../../shared/types/library';

/**
 * Page-range planning and progress.
 *
 * A large document is split into sections of a fixed page count. Each section
 * is processed on its own, so a failure stays local and a retry does not repeat
 * work that already succeeded.
 */

export interface PageRange {
  index: number;
  pageStart: number;
  pageEnd: number;
}

/** Split `start..end` into sections of at most `chunkSize` pages. */
export function planSections(
  pageCount: number,
  start = 1,
  end = pageCount,
  chunkSize: number = LIBRARY_LIMITS.sectionPageCount,
): PageRange[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) return [];
  if (!Number.isInteger(chunkSize) || chunkSize < 1) return [];

  const from = Math.max(1, Math.min(start, pageCount));
  const to = Math.max(from, Math.min(end, pageCount));

  const sections: PageRange[] = [];
  let index = 0;
  for (let pageStart = from; pageStart <= to; pageStart += chunkSize) {
    const pageEnd = Math.min(pageStart + chunkSize - 1, to);
    sections.push({ index, pageStart, pageEnd });
    index += 1;
  }
  return sections;
}

export function sectionOfPage(pageNumber: number, sections: readonly PageRange[]): PageRange | null {
  return sections.find((section) => pageNumber >= section.pageStart && pageNumber <= section.pageEnd) ?? null;
}

export function progressPercent(processed: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const value = Math.round((Math.max(0, processed) / total) * 100);
  return Math.max(0, Math.min(100, value));
}

export interface PageState {
  pageNumber: number;
  status: PageStatus;
}

export interface PageSummary {
  total: number;
  extracted: number;
  failed: number;
  pending: number;
  skipped: number;
}

export function summarizePages(pages: readonly PageState[]): PageSummary {
  const summary: PageSummary = { total: pages.length, extracted: 0, failed: 0, pending: 0, skipped: 0 };
  for (const page of pages) {
    if (page.status === 'extracted') summary.extracted += 1;
    else if (page.status === 'failed') summary.failed += 1;
    else if (page.status === 'skipped') summary.skipped += 1;
    else summary.pending += 1;
  }
  return summary;
}

/**
 * Pages a retry must look at. Successful pages are never reprocessed by a retry,
 * so a second run cannot duplicate them.
 */
export function selectPagesForRetry(
  pages: readonly PageState[],
  requested?: readonly number[] | null,
): number[] {
  const failed = pages.filter((page) => page.status === 'failed').map((page) => page.pageNumber);
  if (!requested || requested.length === 0) return failed.sort((a, b) => a - b);
  const allowed = new Set(failed);
  return [...new Set(requested)].filter((page) => allowed.has(page)).sort((a, b) => a - b);
}

/** Status of a section from the pages inside it. */
export function deriveSectionStatus(pages: readonly PageState[]): SectionStatus {
  if (pages.length === 0) return 'pending';
  if (pages.every((page) => page.status === 'extracted' || page.status === 'skipped')) {
    return 'completed';
  }
  if (pages.every((page) => page.status === 'pending')) return 'pending';
  return 'failed';
}

/**
 * Document status from page results.
 * - every page extracted → completed
 * - nothing extracted → failed
 * - something in between → partially_processed
 */
export function deriveDocumentStatus(summary: PageSummary): DocumentStatus {
  if (summary.total === 0) return 'failed';
  if (summary.extracted === summary.total) return 'completed';
  if (summary.extracted === 0) return 'failed';
  return 'partially_processed';
}

/** The page range the user asked for, clamped to the real page count. */
export function resolvePageRange(
  pageCount: number,
  start?: number | null,
  end?: number | null,
): { start: number; end: number } {
  const from = Math.max(1, Math.min(start ?? 1, pageCount));
  const to = Math.max(from, Math.min(end ?? pageCount, pageCount));
  return { start: from, end: to };
}
