import { QUESTION_LIMITS } from '../../shared/constants/question-bank';

/**
 * Duplicate detection.
 *
 * The key is the normalised stem, so an exact repeat is blocked by a database
 * index as well as by this module. Wording that is close but not identical is
 * reported as a warning, never merged automatically.
 */

const PUNCTUATION = /[.,;:!?'"“”‘’()[\]{}<>/\\|@#$%^&*_+=~`।॥-]+/g;

export function normaliseStem(stem: string): string {
  return stem
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

/** The stored duplicate key. Short stems are padded by the caller's length check. */
export function duplicateKey(stem: string): string {
  return normaliseStem(stem);
}

function tokenSet(text: string): Set<string> {
  return new Set(
    normaliseStem(text)
      .split(' ')
      .filter((word) => word.length > 1),
  );
}

/** Jaccard similarity of the two word sets, from 0 to 1. */
export function similarity(left: string, right: string): number {
  const a = tokenSet(left);
  const b = tokenSet(right);
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;

  let shared = 0;
  for (const word of a) {
    if (b.has(word)) shared += 1;
  }
  return shared / (a.size + b.size - shared);
}

export interface DuplicateCandidate {
  id: string;
  stem: string;
  status: string;
}

export interface DuplicateReport {
  /** Same normalised stem and not archived. This is an error, not a warning. */
  exact: DuplicateCandidate | null;
  /** Close wording. Each one is a review warning. */
  similar: { candidate: DuplicateCandidate; similarity: number }[];
}

export function findDuplicates(
  input: { stem: string },
  candidates: readonly DuplicateCandidate[],
): DuplicateReport {
  const key = duplicateKey(input.stem);
  const live = candidates.filter((candidate) => candidate.status !== 'archived');

  const exact = live.find((candidate) => duplicateKey(candidate.stem) === key) ?? null;
  const similar = live
    .filter((candidate) => candidate.id !== exact?.id)
    .map((candidate) => ({ candidate, similarity: similarity(input.stem, candidate.stem) }))
    .filter((row) => row.similarity >= QUESTION_LIMITS.duplicateWarnSimilarity)
    .sort((left, right) => right.similarity - left.similarity);

  return { exact, similar };
}

/** The highest similarity against the live bank, used as a validation signal. */
export function highestSimilarity(
  stem: string,
  candidates: readonly DuplicateCandidate[],
): number {
  return candidates
    .filter((candidate) => candidate.status !== 'archived')
    .reduce((highest, candidate) => Math.max(highest, similarity(stem, candidate.stem)), 0);
}
