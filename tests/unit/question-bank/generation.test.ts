import { describe, expect, it } from 'vitest';
import {
  createQuestionGenerationProvider,
  detectAmbiguity,
  reviewGeneratedCandidates,
  unconfiguredQuestionGenerationProvider,
  type GeneratedQuestionCandidate,
} from '@modules/question-bank/generation';

const candidate: GeneratedQuestionCandidate = {
  stem: 'Which body prepares the annual budget of the Government of Nepal?',
  options: ['Ministry of Finance', 'Parliament', 'Supreme Court', 'Election Commission'],
  correctPositions: [1],
  explanation: 'The Ministry of Finance prepares the budget for the Government of Nepal.',
  pageNumbers: [4],
};

const baseReview = {
  existing: [],
  allowedPageNumbers: [4, 5],
  extractionNeedsReview: false,
  extractionConfidence: 0.95,
  sourceExcerptLength: 800,
};

describe('generation provider', () => {
  it('reports provider_not_configured and stores nothing by default', async () => {
    const provider = createQuestionGenerationProvider({});
    expect(provider.isConfigured()).toBe(false);
    const result = await provider.generate({
      paperId: 'p',
      documentId: 'd',
      chapterId: null,
      pageNumbers: [1],
      sourceText: 'text',
      count: 1,
      language: 'ne',
    });
    expect(result.error?.code).toBe('provider_not_configured');
    expect(result.data).toBeNull();
  });

  it('reports the same for a named provider that has no adapter', async () => {
    const provider = createQuestionGenerationProvider({ AI_QUESTION_PROVIDER: 'gemini' });
    expect(provider.id).toBe('gemini');
    expect(provider.isConfigured()).toBe(false);
    const result = await provider.generate({
      paperId: 'p',
      documentId: 'd',
      chapterId: null,
      pageNumbers: [1],
      sourceText: 'text',
      count: 1,
      language: 'ne',
    });
    expect(result.error?.code).toBe('provider_not_configured');
    expect(unconfiguredQuestionGenerationProvider.isConfigured()).toBe(false);
  });
});

describe('generation review', () => {
  it('accepts a well-sourced candidate with an auto-approve decision', () => {
    const review = reviewGeneratedCandidates({ ...baseReview, candidates: [candidate] });
    expect(review.accepted).toHaveLength(1);
    expect(review.blocked).toHaveLength(0);
    expect(review.accepted[0]!.validation.decision).toBe('auto_approve');
  });

  it('blocks a candidate with no explanation from auto-approval but keeps it for review', () => {
    const review = reviewGeneratedCandidates({
      ...baseReview,
      candidates: [{ ...candidate, explanation: null }],
    });
    expect(review.accepted).toHaveLength(1);
    expect(review.accepted[0]!.validation.decision).toBe('review');
  });

  it('blocks a cited page that was not sent to the provider', () => {
    const review = reviewGeneratedCandidates({
      ...baseReview,
      candidates: [{ ...candidate, pageNumbers: [99] }],
    });
    expect(review.blocked).toHaveLength(1);
    expect(review.blocked[0]!.structuralIssues.join(' ')).toContain('page that was not sent');
  });

  it('blocks an exact duplicate of a live question', () => {
    const review = reviewGeneratedCandidates({
      ...baseReview,
      candidates: [candidate],
      existing: [{ id: 'old', stem: candidate.stem.toUpperCase(), status: 'approved' }],
    });
    expect(review.blocked).toHaveLength(1);
    expect(review.blocked[0]!.duplicateOf).toBe('old');
  });

  it('ignores an archived duplicate', () => {
    const review = reviewGeneratedCandidates({
      ...baseReview,
      candidates: [candidate],
      existing: [{ id: 'old', stem: candidate.stem, status: 'archived' }],
    });
    expect(review.blocked).toHaveLength(0);
  });

  it('blocks ambiguous options such as "all of the above"', () => {
    expect(detectAmbiguity(['A', 'All of the above'])).toHaveLength(1);
    const review = reviewGeneratedCandidates({
      ...baseReview,
      candidates: [{ ...candidate, options: ['A', 'B', 'C', 'All of the above'] }],
    });
    expect(review.blocked).toHaveLength(1);
    expect(review.blocked[0]!.validation.reasons.join(' ')).toContain('ambiguous');
  });

  it('keeps an uncertain extraction in review, not approved', () => {
    const review = reviewGeneratedCandidates({
      ...baseReview,
      candidates: [candidate],
      extractionNeedsReview: true,
    });
    expect(review.accepted[0]!.validation.decision).toBe('review');
    expect(review.accepted[0]!.validation.reasons.join(' ')).toContain('uncertain');
  });
});
