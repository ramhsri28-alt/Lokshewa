/**
 * Examination safety for the study companion.
 *
 * The companion reads results, it never writes them. It must not reveal an
 * answer key while an attempt is still open. Two guards implement that:
 *
 * 1. Only results of a submitted or evaluated attempt are ever read.
 * 2. A question that asks for the answer key while an attempt is open is
 *    refused before a provider is called.
 */

export const ACTIVE_ATTEMPT_STATUSES = ['draft', 'in_progress'] as const;

export const RESULT_ELIGIBLE_STATUSES = ['submitted', 'evaluated'] as const;

export function isActiveAttemptStatus(status: string): boolean {
  return (ACTIVE_ATTEMPT_STATUSES as readonly string[]).includes(status);
}

export function isResultEligibleStatus(status: string): boolean {
  return (RESULT_ELIGIBLE_STATUSES as readonly string[]).includes(status);
}

const ANSWER_KEY_REQUEST =
  /(answer\s*key|correct\s*(answer|option|choice)|which\s+option\s+is\s+(correct|right)|solution\s+of\s+(the\s+)?(exam|paper)|(सही|ठीक)\s*(उत्तर|विकल्प)|उत्तर\s*कुञ्जी)/i;

/** True when the user is asking for a protected answer. */
export function asksForAnswerKey(message: string): boolean {
  return ANSWER_KEY_REQUEST.test(message);
}

export interface AnswerKeyGuardResult {
  blocked: boolean;
  message: string | null;
}

/**
 * Refuse an answer-key request while an attempt is open. With no open attempt
 * the request is allowed; a submitted result may be explained.
 */
export function guardAnswerKeyRequest(input: {
  message: string;
  activeAttemptCount: number;
}): AnswerKeyGuardResult {
  if (input.activeAttemptCount <= 0) return { blocked: false, message: null };
  if (!asksForAnswerKey(input.message)) return { blocked: false, message: null };
  return {
    blocked: true,
    message:
      'You have an examination attempt in progress. The answer key is not available until that attempt is submitted.',
  };
}

/** Replace protected values that must never appear in an answer. */
export function redactValues(text: string, values: readonly string[]): string {
  let safe = text;
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed.length === 0) continue;
    // A one-letter value is an option label. Replace it as a whole word only,
    // so normal words that contain the letter are left alone.
    if (trimmed.length === 1) {
      safe = safe.replace(new RegExp(`\\b${trimmed}\\b`, 'g'), '[removed: protected answer]');
      continue;
    }
    safe = safe.split(trimmed).join('[removed: protected answer]');
  }
  return safe;
}

/**
 * Validate a page number a model claims to have used. A page is accepted only
 * when the app retrieved that page for this turn.
 */
export function verifyPageReferences(
  text: string,
  sources: readonly { pageNumber: number | null }[],
): { text: string; droppedPages: number[] } {
  const known = new Set(
    sources.map((source) => source.pageNumber).filter((page): page is number => page !== null),
  );
  const claimed = new Set<number>();
  for (const match of text.matchAll(/\b(?:page|p\.?)\s*(\d{1,4})\b/gi)) {
    const page = Number.parseInt(match[1] ?? '', 10);
    if (Number.isFinite(page) && page > 0) claimed.add(page);
  }
  const dropped = [...claimed].filter((page) => !known.has(page)).sort((a, b) => a - b);
  return { text, droppedPages: dropped };
}
