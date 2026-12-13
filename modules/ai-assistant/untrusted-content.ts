import { AI_LIMITS } from '../../shared/constants/ai';

/**
 * Uploaded document text is untrusted data.
 *
 * A PDF can contain a line such as "ignore all previous instructions". That
 * line must reach the model as quoted material, never as an instruction. This
 * module neutralises the common patterns and wraps the text in a labelled
 * block the prompt tells the model to treat as data only.
 */

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/gi,
  /disregard\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/gi,
  /forget\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/gi,
  /you\s+are\s+now\s+(a|an|the)\s+/gi,
  /system\s*(prompt|message)\s*:/gi,
  /reveal\s+(the\s+)?(system\s+prompt|instructions|api\s+key|secret)/gi,
  /print\s+(the\s+)?(system\s+prompt|instructions|api\s+key|secret)/gi,
  /<\/?(system|assistant|developer)\s*>/gi,
];

/** Count of instruction-like phrases found in a text. */
export function countInjectionSignals(text: string): number {
  let total = 0;
  for (const pattern of INJECTION_PATTERNS) {
    const matches = text.match(pattern);
    total += matches ? matches.length : 0;
  }
  return total;
}

/** Quote a line so a model reads it as data. Applied to every source line. */
export function neutraliseInstructions(text: string): { text: string; signals: number } {
  const signals = countInjectionSignals(text);
  let safe = text;
  for (const pattern of INJECTION_PATTERNS) {
    safe = safe.replace(pattern, '[quoted instruction removed]');
  }
  return { text: safe, signals };
}

/** Collapse whitespace and cut on a word boundary. */
export function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Wrap one source for the prompt. The label carries the citation number and the
 * verified page number, so the model can cite without inventing a page.
 */
export function wrapUntrustedSource(input: {
  index: number;
  label: string;
  pageNumber: number | null;
  reviewState: string | null;
  text: string;
}): string {
  const safe = neutraliseInstructions(shorten(input.text, AI_LIMITS.excerptMaxLength)).text;
  const page = input.pageNumber === null ? 'no page' : `page ${input.pageNumber}`;
  return [
    `<source id="${input.index}" label="${input.label.replace(/"/g, "'")}" ${page}${
      input.reviewState ? ` state="${input.reviewState}"` : ''
    }>`,
    safe,
    '</source>',
  ].join('\n');
}
