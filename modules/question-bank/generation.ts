import type { ApiResult } from '../../shared/types/api';
import { QUESTION_LIMITS } from '../../shared/constants/question-bank';
import type { QuestionDifficulty } from '../../shared/types/question-bank';
import type { DuplicateCandidate } from './duplicates';
import { highestSimilarity } from './duplicates';
import { validateQuestionDraft } from './questions';
import { validateQuestionSignals, type ValidationOutcome } from './validation';

/**
 * AI question generation interface.
 *
 * No provider adapter exists in this task. With no key the interface returns
 * `provider_not_configured` and no question is created. Nothing is simulated.
 *
 * A provider response is only a candidate. It must pass structural validation,
 * hybrid validation and duplicate detection before it can be stored, and only a
 * clean result may be auto-approved.
 */

export interface GeneratedQuestionCandidate {
  stem: string;
  options: string[];
  /** 1-based option numbers. At least one must be inside the option list. */
  correctPositions: number[];
  explanation: string | null;
  difficulty?: QuestionDifficulty;
  /** Pages the provider says it used. Checked against the requested pages. */
  pageNumbers?: number[];
}

export interface QuestionGenerationRequest {
  paperId: string;
  documentId: string;
  chapterId: string | null;
  pageNumbers: readonly number[];
  sourceText: string;
  count: number;
  language: 'ne' | 'en';
  difficulty?: QuestionDifficulty;
}

export interface QuestionGenerationResponse {
  questions: GeneratedQuestionCandidate[];
  provider: string;
  model: string | null;
}

export interface QuestionGenerationProvider {
  readonly id: string;
  isConfigured(): boolean;
  generate(request: QuestionGenerationRequest): Promise<ApiResult<QuestionGenerationResponse>>;
}

/** The honest default. No text is produced, so no fabricated question is stored. */
export const unconfiguredQuestionGenerationProvider: QuestionGenerationProvider = {
  id: 'none',
  isConfigured() {
    return false;
  },
  async generate() {
    return {
      data: null,
      error: {
        code: 'provider_not_configured',
        message:
          'Question generation needs an AI provider, and none is configured. Write questions by hand instead. No question was generated.',
      },
    };
  },
};

export type AiEnvSource = Record<string, string | undefined>;

/** Gemini, OpenRouter, NVIDIA NIM and Groq adapters belong to Stage 5/6. */
export function createQuestionGenerationProvider(
  source: AiEnvSource = process.env,
): QuestionGenerationProvider {
  const requested = (source.AI_QUESTION_PROVIDER ?? 'none').trim().toLowerCase();
  if (!requested || requested === 'none') return unconfiguredQuestionGenerationProvider;
  return {
    id: requested,
    isConfigured() {
      return false;
    },
    async generate() {
      return {
        data: null,
        error: {
          code: 'provider_not_configured',
          message: `The "${requested}" provider has no adapter in this version. No question was generated.`,
        },
      };
    },
  };
}

export interface GenerationReviewInput {
  candidates: readonly GeneratedQuestionCandidate[];
  existing: readonly DuplicateCandidate[];
  /** The requested pages, used to reject a citation the app did not send. */
  allowedPageNumbers: readonly number[];
  extractionNeedsReview: boolean;
  extractionConfidence: number | null;
  sourceExcerptLength: number;
}

export interface ReviewedCandidate {
  candidate: GeneratedQuestionCandidate;
  validation: ValidationOutcome;
  structuralIssues: string[];
  /** Same wording already in the bank. Never auto-approved. */
  duplicateOf: string | null;
  blocked: boolean;
}

export interface GenerationReview {
  accepted: ReviewedCandidate[];
  blocked: ReviewedCandidate[];
}

const AMBIGUOUS_PHRASES = [
  'all of the above',
  'none of the above',
  'both a and b',
  'माथिका सबै',
  'माथिको सबै',
  'कुनै पनि होइन',
];

export function detectAmbiguity(options: readonly string[]): string[] {
  const flags: string[] = [];
  for (const option of options) {
    const normalised = option.trim().toLowerCase();
    if (!normalised) continue;
    if (AMBIGUOUS_PHRASES.some((phrase) => normalised === phrase)) {
      flags.push(normalised);
    }
  }
  return flags;
}

/**
 * Review generated candidates. A candidate is blocked by a structural problem or
 * a near duplicate. Anything else becomes a review item with clear reasons.
 */
export function reviewGeneratedCandidates(input: GenerationReviewInput): GenerationReview {
  const accepted: ReviewedCandidate[] = [];
  const blocked: ReviewedCandidate[] = [];

  for (const candidate of input.candidates) {
    const structuralIssues = validateQuestionDraft({
      questionType: 'mcq_single',
      stem: candidate.stem,
      options: candidate.options.map((text) => ({ text })),
      correctPositions: candidate.correctPositions,
      explanation: candidate.explanation,
      difficulty: candidate.difficulty ?? 'unknown',
    }).map((issue) => issue.message);

    const citedPages = candidate.pageNumbers ?? [];
    if (citedPages.some((page) => !input.allowedPageNumbers.includes(page))) {
      structuralIssues.push('The provider cited a page that was not sent to it.');
    }

    const duplicateSimilarity = highestSimilarity(candidate.stem, input.existing);
    const validation = validateQuestionSignals({
      origin: 'generated',
      correctCount: candidate.correctPositions.length,
      optionCount: candidate.options.length,
      stemLength: candidate.stem.trim().length,
      explanationLength: candidate.explanation?.trim().length ?? 0,
      sourceCount: 1,
      sourceHasPage: citedPages.length > 0,
      sourceExcerptLength: input.sourceExcerptLength,
      extractionNeedsReview: input.extractionNeedsReview,
      extractionConfidence: input.extractionConfidence,
      duplicateSimilarity,
      ambiguityFlags: detectAmbiguity(candidate.options),
    });

    const exactDuplicate =
      input.existing.find(
        (row) =>
          row.status !== 'archived' &&
          row.stem.trim().toLowerCase() === candidate.stem.trim().toLowerCase(),
      ) ?? null;

    const isBlocked =
      structuralIssues.length > 0 ||
      validation.decision === 'blocked' ||
      duplicateSimilarity >= QUESTION_LIMITS.duplicateBlockSimilarity ||
      exactDuplicate !== null;

    const reviewed: ReviewedCandidate = {
      candidate,
      validation,
      structuralIssues,
      duplicateOf: exactDuplicate?.id ?? null,
      blocked: isBlocked,
    };

    if (isBlocked) blocked.push(reviewed);
    else accepted.push(reviewed);
  }

  return { accepted, blocked };
}
