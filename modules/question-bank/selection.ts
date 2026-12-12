import type { SelectableQuestion } from './selection-types';
import { canSelectForPractice } from './questions';

/**
 * Question selection and option order.
 *
 * Only approved questions can be selected. The randomiser is seeded so a test
 * can check the same order twice, and so a frozen attempt can be reproduced.
 * No selection rule uses an official examination pattern.
 */

export type { SelectableQuestion };

/** xmur3 string hash plus mulberry32: small, deterministic, dependency free. */
export function createSeededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let index = 0; index < seed.length; index += 1) {
    h = Math.imul(h ^ seed.charCodeAt(index), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithSeed<T>(items: readonly T[], seed: string): T[] {
  const random = createSeededRandom(seed);
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const temporary = copy[index];
    copy[index] = copy[swap] as T;
    copy[swap] = temporary as T;
  }
  return copy;
}

export interface SelectionScope {
  paperId: string;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  documentId?: string | null;
}

/** Every given scope field must match. A question without the field is excluded. */
export function matchesScope(question: SelectableQuestion, scope: SelectionScope): boolean {
  if (question.paperId !== scope.paperId) return false;
  if (scope.subjectId && question.subjectId !== scope.subjectId) return false;
  if (scope.chapterId && question.chapterId !== scope.chapterId) return false;
  if (scope.topicId && question.topicId !== scope.topicId) return false;
  if (scope.documentId) {
    const inDocument =
      question.sourceDocumentId === scope.documentId ||
      question.sourceChapterId === scope.documentId;
    if (!inDocument) return false;
  }
  return true;
}

export function eligibleQuestions(
  candidates: readonly SelectableQuestion[],
  scope: SelectionScope,
  excludeIds: readonly string[] = [],
): SelectableQuestion[] {
  const excluded = new Set(excludeIds);
  const seenKeys = new Set<string>();
  const eligible: SelectableQuestion[] = [];

  for (const question of candidates) {
    if (excluded.has(question.id)) continue;
    if (!canSelectForPractice(question.status)) continue;
    if (!matchesScope(question, scope)) continue;
    // The bank should already block an exact duplicate; this keeps a frozen
    // attempt from showing the same wording twice.
    if (seenKeys.has(question.duplicateKey)) continue;
    seenKeys.add(question.duplicateKey);
    eligible.push(question);
  }
  return eligible;
}

export interface SelectQuestionsInput {
  candidates: readonly SelectableQuestion[];
  scope: SelectionScope;
  count: number;
  randomize: boolean;
  seed: string;
  excludeIds?: readonly string[];
}

export interface SelectionOutcome {
  questions: SelectableQuestion[];
  /** Eligible questions before the count was applied. */
  eligibleCount: number;
  shortfall: number;
}

export function selectQuestions(input: SelectQuestionsInput): SelectionOutcome {
  const eligible = eligibleQuestions(input.candidates, input.scope, input.excludeIds ?? []);
  const ordered = input.randomize ? shuffleWithSeed(eligible, input.seed) : eligible;
  const wanted = Math.max(0, Math.min(input.count, ordered.length));
  const questions = ordered.slice(0, wanted);

  return {
    questions,
    eligibleCount: eligible.length,
    shortfall: Math.max(0, input.count - questions.length),
  };
}

/** Reorder the options of one question for display and storage order. */
export function orderOptions<T extends { text: string }>(
  options: readonly T[],
  randomize: boolean,
  seed: string,
): T[] {
  return randomize ? shuffleWithSeed(options, seed) : [...options];
}

/** Counts for the practice setup screen. Never an official claim. */
export function availabilityByScope(
  candidates: readonly SelectableQuestion[],
): { paper: Record<string, number>; subject: Record<string, number>; chapter: Record<string, number>; topic: Record<string, number>; document: Record<string, number> } {
  const paper: Record<string, number> = {};
  const subject: Record<string, number> = {};
  const chapter: Record<string, number> = {};
  const topic: Record<string, number> = {};
  const document: Record<string, number> = {};

  for (const question of candidates) {
    if (!canSelectForPractice(question.status)) continue;
    paper[question.paperId] = (paper[question.paperId] ?? 0) + 1;
    if (question.subjectId) subject[question.subjectId] = (subject[question.subjectId] ?? 0) + 1;
    if (question.chapterId) chapter[question.chapterId] = (chapter[question.chapterId] ?? 0) + 1;
    if (question.topicId) topic[question.topicId] = (topic[question.topicId] ?? 0) + 1;
    if (question.sourceDocumentId) {
      document[question.sourceDocumentId] = (document[question.sourceDocumentId] ?? 0) + 1;
    }
  }

  return { paper, subject, chapter, topic, document };
}
