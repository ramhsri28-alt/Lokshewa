import { describe, expect, it } from 'vitest';
import {
  QUESTION_TRANSITIONS,
  canSelectForPractice,
  canTransitionQuestion,
  isQuestionEditable,
  normaliseOptions,
  statusAfterEdit,
  validateQuestionDraft,
} from '@modules/question-bank/questions';
import {
  duplicateKey,
  findDuplicates,
  highestSimilarity,
  similarity,
} from '@modules/question-bank/duplicates';
import { validateQuestionSignals } from '@modules/question-bank/validation';
import {
  availabilityByScope,
  eligibleQuestions,
  orderOptions,
  selectQuestions,
  shuffleWithSeed,
} from '@modules/question-bank/selection';
import type { SelectableQuestion } from '@modules/question-bank/selection-types';

const draft = {
  questionType: 'mcq_single' as const,
  stem: 'Which Article of the Constitution of Nepal guarantees the right to education?',
  options: [{ text: 'Article 31' }, { text: 'Article 18' }, { text: 'Article 27' }],
  correctPositions: [1],
  explanation: 'Article 31 places the right to education in the fundamental rights chapter.',
  difficulty: 'medium' as const,
};

function selectable(overrides: Partial<SelectableQuestion> = {}): SelectableQuestion {
  return {
    id: 'q1',
    paperId: 'paper-1',
    subjectId: null,
    chapterId: null,
    topicId: null,
    sourceDocumentId: null,
    sourceChapterId: null,
    difficulty: 'unknown',
    status: 'approved',
    duplicateKey: 'a question',
    ...overrides,
  };
}

describe('question rules', () => {
  it('accepts a complete single-answer draft', () => {
    expect(validateQuestionDraft(draft)).toEqual([]);
  });

  it('refuses two correct options and repeated option text', () => {
    const issues = validateQuestionDraft({
      ...draft,
      correctPositions: [1, 2],
      options: [{ text: 'Same' }, { text: 'Same' }],
    });
    const messages = issues.map((issue) => issue.message).join(' ');
    expect(messages).toContain('exactly one correct option');
    expect(messages).toContain('Two options have the same text');
  });

  it('refuses a correct option outside the list', () => {
    const issues = validateQuestionDraft({ ...draft, correctPositions: [4] });
    expect(issues.some((issue) => issue.message.includes('must be one of the given options'))).toBe(
      true,
    );
  });

  it('numbers options from one', () => {
    expect(normaliseOptions([{ text: ' A ' }, { text: 'B' }])).toEqual([
      { position: 1, text: 'A' },
      { position: 2, text: 'B' },
    ]);
  });

  it('moves an edited approved question back to review', () => {
    expect(statusAfterEdit('approved')).toBe('needs_review');
    expect(statusAfterEdit('draft')).toBe('draft');
    expect(statusAfterEdit('needs_review')).toBe('needs_review');
  });

  it('keeps an archived question read-only until it is restored', () => {
    expect(isQuestionEditable('archived')).toBe(false);
    expect(canTransitionQuestion('archived', 'draft')).toBe(true);
    expect(canTransitionQuestion('archived', 'approved')).toBe(false);
    expect(QUESTION_TRANSITIONS.archived).toEqual(['draft']);
  });

  it('selects only approved questions', () => {
    expect(canSelectForPractice('approved')).toBe(true);
    for (const status of ['draft', 'needs_review', 'rejected', 'archived'] as const) {
      expect(canSelectForPractice(status)).toBe(false);
    }
  });
});

describe('duplicate detection', () => {
  it('normalises case and punctuation into one key', () => {
    expect(duplicateKey('What is  Article 31?')).toBe('what is article 31');
    expect(duplicateKey('What is Article 31')).toBe(duplicateKey('what is article 31?'));
  });

  it('finds an exact live duplicate but ignores an archived one', () => {
    const live = findDuplicates({ stem: 'What is Article 31?' }, [
      { id: 'a', stem: 'what is article 31', status: 'draft' },
    ]);
    expect(live.exact?.id).toBe('a');

    const archived = findDuplicates({ stem: 'What is Article 31?' }, [
      { id: 'b', stem: 'what is article 31', status: 'archived' },
    ]);
    expect(archived.exact).toBeNull();
  });

  it('warns about close wording without merging it', () => {
    expect(similarity('right to education article 31', 'right to education article 32')).toBeGreaterThan(0.6);
    expect(highestSimilarity('nothing like the others', [])).toBe(0);
  });
});

describe('hybrid validation', () => {
  const strongSignals = {
    origin: 'generated' as const,
    correctCount: 1,
    optionCount: 4,
    stemLength: 60,
    explanationLength: 40,
    sourceCount: 1,
    sourceHasPage: true,
    sourceExcerptLength: 200,
    extractionNeedsReview: false,
    extractionConfidence: 0.95,
    duplicateSimilarity: 0.1,
    ambiguityFlags: [] as string[],
  };

  it('auto-approves only a generated question with every strong signal', () => {
    const outcome = validateQuestionSignals(strongSignals);
    expect(outcome.decision).toBe('auto_approve');
    expect(outcome.confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('never auto-approves a manual question', () => {
    const outcome = validateQuestionSignals({ ...strongSignals, origin: 'manual' });
    expect(outcome.decision).toBe('review');
  });

  it('sends an uncertain source or missing explanation to review', () => {
    const uncertain = validateQuestionSignals({ ...strongSignals, extractionNeedsReview: true });
    expect(uncertain.decision).toBe('review');
    const noExplanation = validateQuestionSignals({ ...strongSignals, explanationLength: 0 });
    expect(noExplanation.decision).toBe('review');
  });

  it('blocks ambiguity and a near duplicate', () => {
    expect(
      validateQuestionSignals({ ...strongSignals, ambiguityFlags: ['all of the above'] }).decision,
    ).toBe('blocked');
    expect(
      validateQuestionSignals({ ...strongSignals, duplicateSimilarity: 0.99 }).decision,
    ).toBe('blocked');
    expect(validateQuestionSignals({ ...strongSignals, correctCount: 2 }).decision).toBe('blocked');
  });
});

describe('question selection', () => {
  const candidates: SelectableQuestion[] = [
    selectable({ id: 'a', subjectId: 's1', duplicateKey: 'a' }),
    selectable({ id: 'b', subjectId: 's2', duplicateKey: 'b' }),
    selectable({ id: 'c', status: 'draft', duplicateKey: 'c' }),
  ];

  it('excludes unapproved questions', () => {
    const eligible = eligibleQuestions(candidates, { paperId: 'paper-1' });
    expect(eligible.map((question) => question.id)).toEqual(['a', 'b']);
  });

  it('applies every given scope field', () => {
    const eligible = eligibleQuestions(candidates, { paperId: 'paper-1', subjectId: 's2' });
    expect(eligible.map((question) => question.id)).toEqual(['b']);
  });

  it('reports the shortfall honestly', () => {
    const outcome = selectQuestions({
      candidates,
      scope: { paperId: 'paper-1' },
      count: 5,
      randomize: false,
      seed: 'x',
    });
    expect(outcome.questions).toHaveLength(2);
    expect(outcome.shortfall).toBe(3);
  });

  it('gives the same order for the same seed and a stable option order', () => {
    const ids = ['1', '2', '3', '4', '5'];
    expect(shuffleWithSeed(ids, 'seed-a')).toEqual(shuffleWithSeed(ids, 'seed-a'));
    const options = [
      { position: 1, text: 'A' },
      { position: 2, text: 'B' },
      { position: 3, text: 'C' },
    ];
    const first = orderOptions(options, true, 'attempt:q');
    const second = orderOptions(options, true, 'attempt:q');
    expect(first).toEqual(second);
    expect(first.map((option) => option.position).sort()).toEqual([1, 2, 3]);
  });

  it('counts only approved questions on the setup screen', () => {
    const counts = availabilityByScope(candidates);
    expect(counts.paper['paper-1']).toBe(2);
    expect(counts.subject.s1).toBe(1);
  });
});
