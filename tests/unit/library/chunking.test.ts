import { describe, expect, it } from 'vitest';
import {
  deriveDocumentStatus,
  deriveSectionStatus,
  planSections,
  progressPercent,
  resolvePageRange,
  selectPagesForRetry,
  summarizePages,
} from '@modules/notes-intelligence/chunking';

describe('page-range planning', () => {
  it('splits a large document into sections of ten pages', () => {
    const sections = planSections(25);
    expect(sections).toEqual([
      { index: 0, pageStart: 1, pageEnd: 10 },
      { index: 1, pageStart: 11, pageEnd: 20 },
      { index: 2, pageStart: 21, pageEnd: 25 },
    ]);
  });

  it('plans a user-selected page range and keeps the numbering inside it', () => {
    expect(planSections(25, 12, 19)).toEqual([{ index: 0, pageStart: 12, pageEnd: 19 }]);
  });

  it('never plans a page outside the document', () => {
    expect(resolvePageRange(5, 3, 99)).toEqual({ start: 3, end: 5 });
    expect(resolvePageRange(5, -2, null)).toEqual({ start: 1, end: 5 });
    expect(planSections(0)).toEqual([]);
  });

  it('computes progress from extracted pages', () => {
    expect(progressPercent(0, 10)).toBe(0);
    expect(progressPercent(5, 10)).toBe(50);
    expect(progressPercent(10, 10)).toBe(100);
    expect(progressPercent(5, 0)).toBe(0);
  });
});

describe('page and section results', () => {
  it('summarises page states', () => {
    const summary = summarizePages([
      { pageNumber: 1, status: 'extracted' },
      { pageNumber: 2, status: 'failed' },
      { pageNumber: 3, status: 'pending' },
    ]);
    expect(summary).toEqual({ total: 3, extracted: 1, failed: 1, pending: 1, skipped: 0 });
  });

  it('derives the document status from the pages', () => {
    expect(deriveDocumentStatus({ total: 2, extracted: 2, failed: 0, pending: 0, skipped: 0 })).toBe(
      'completed',
    );
    expect(deriveDocumentStatus({ total: 2, extracted: 1, failed: 1, pending: 0, skipped: 0 })).toBe(
      'partially_processed',
    );
    expect(deriveDocumentStatus({ total: 2, extracted: 0, failed: 2, pending: 0, skipped: 0 })).toBe(
      'failed',
    );
    expect(deriveDocumentStatus({ total: 0, extracted: 0, failed: 0, pending: 0, skipped: 0 })).toBe(
      'failed',
    );
  });

  it('marks a section failed when one page inside it failed', () => {
    expect(
      deriveSectionStatus([
        { pageNumber: 1, status: 'extracted' },
        { pageNumber: 2, status: 'failed' },
      ]),
    ).toBe('failed');
    expect(
      deriveSectionStatus([
        { pageNumber: 1, status: 'extracted' },
        { pageNumber: 2, status: 'extracted' },
      ]),
    ).toBe('completed');
    expect(deriveSectionStatus([])).toBe('pending');
  });
});

describe('retry selection', () => {
  const pages = [
    { pageNumber: 1, status: 'extracted' as const },
    { pageNumber: 2, status: 'failed' as const },
    { pageNumber: 3, status: 'failed' as const },
  ];

  it('selects only failed pages, so a retry never repeats a successful page', () => {
    expect(selectPagesForRetry(pages)).toEqual([2, 3]);
  });

  it('ignores a requested page that did not fail', () => {
    expect(selectPagesForRetry(pages, [1, 3])).toEqual([3]);
  });

  it('deduplicates a retry request', () => {
    expect(selectPagesForRetry(pages, [2, 2, 3])).toEqual([2, 3]);
  });
});
