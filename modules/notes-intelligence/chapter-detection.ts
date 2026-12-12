/**
 * Chapter detection from extracted page text.
 *
 * This is a suggestion only. It looks for a heading line at the top of a page.
 * If the text gives no evidence, it returns nothing: the app must not invent
 * chapter boundaries. A suggestion is always stored as `suggested`, never as
 * `confirmed`.
 */

export interface ChapterPage {
  pageNumber: number;
  text: string;
}

export interface DetectedChapter {
  title: string;
  pageStart: number;
  pageEnd: number;
  evidence: 'heading_keyword' | 'short_heading_page';
  confidence: 'strong' | 'weak';
}

const HEADING_KEYWORD =
  /^(chapter|unit|part|lesson|section|अध्याय|एकाइ|पाठ|खण्ड)\s*[-–—:]?\s*([0-9०-९]+|[ivxlcdm]+)\b/i;

const MAX_TITLE_LENGTH = 80;
const MAX_HEADING_PAGE_LENGTH = 120;
const MAX_HEADING_PAGE_LINES = 3;

/** The first line with content, trimmed. */
export function firstMeaningfulLine(text: string): string | null {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.replace(/\s+/g, ' ').trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

function contentLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);
}

/**
 * Detect candidate chapters.
 * A page qualifies only when its top line looks like a heading. The final
 * chapter ends on the last page of the document.
 */
export function detectChapters(
  pages: readonly ChapterPage[],
  options: { maxTitleLength?: number } = {},
): DetectedChapter[] {
  const maxTitle = options.maxTitleLength ?? MAX_TITLE_LENGTH;
  const candidates: Omit<DetectedChapter, 'pageEnd'>[] = [];

  for (const page of pages) {
    const lines = contentLines(page.text);
    const first = lines[0];
    if (!first || first.length > maxTitle) continue;

    const headingKeyword = HEADING_KEYWORD.test(first);
    const shortHeadingPage =
      lines.length <= MAX_HEADING_PAGE_LINES &&
      page.text.trim().length <= MAX_HEADING_PAGE_LENGTH &&
      first.length <= maxTitle &&
      !/[.!?]$/.test(first);

    if (!headingKeyword && !shortHeadingPage) continue;

    candidates.push({
      title: first,
      pageStart: page.pageNumber,
      evidence: headingKeyword ? 'heading_keyword' : 'short_heading_page',
      confidence: headingKeyword ? 'strong' : 'weak',
    });
  }

  if (candidates.length === 0) return [];
  if (candidates.length === 1) {
    const only = candidates[0];
    if (!only) return [];
    const lastPage = pages[pages.length - 1]?.pageNumber ?? only.pageStart;
    if (lastPage === only.pageStart) return [];
    return [{ ...only, pageEnd: lastPage }];
  }

  const lastPage = pages[pages.length - 1]?.pageNumber ?? 0;
  return candidates.map((candidate, index) => {
    const next = candidates[index + 1];
    return {
      ...candidate,
      pageEnd: next ? next.pageStart - 1 : lastPage,
    };
  });
}

/** A stable, human-readable title for an undetected range. No invented content. */
export function fallbackChapterTitle(pageStart: number, pageEnd: number): string {
  return pageStart === pageEnd ? `Page ${pageStart}` : `Pages ${pageStart}-${pageEnd}`;
}

/** Trimmed excerpt of a page, used as a source reference. */
export function pageExcerpt(text: string, maxLength = 500): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return null;
  return cleaned.length <= maxLength ? cleaned : `${cleaned.slice(0, maxLength - 1)}…`;
}
