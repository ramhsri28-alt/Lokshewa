import { describe, expect, it } from 'vitest';
import {
  createAttemptSchema,
  saveAttemptAnswersSchema,
} from '../../../shared/schemas/examination';

describe('examination input schemas', () => {
  it('accepts the three paper codes and nothing else', () => {
    expect(createAttemptSchema.safeParse({ paperCode: 'paper-1' }).success).toBe(true);
    expect(createAttemptSchema.safeParse({ paperCode: 'paper-2' }).success).toBe(true);
    expect(createAttemptSchema.safeParse({ paperCode: 'paper-3' }).success).toBe(true);
    expect(createAttemptSchema.safeParse({ paperCode: 'paper-4' }).success).toBe(false);
    expect(createAttemptSchema.safeParse({}).success).toBe(false);
    expect(createAttemptSchema.safeParse(null).success).toBe(false);
  });

  it('accepts an empty answer list', () => {
    expect(saveAttemptAnswersSchema.safeParse({ answers: [] }).success).toBe(true);
  });

  it('refuses two options on a single-answer question', () => {
    const result = saveAttemptAnswersSchema.safeParse({
      answers: [
        {
          questionReference: 'q1',
          position: 1,
          questionType: 'mcq_single',
          optionCount: 4,
          selectedOptions: ['a', 'b'],
          markedForReview: false,
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('accepts several options on a multiple-answer question', () => {
    const result = saveAttemptAnswersSchema.safeParse({
      answers: [
        {
          questionReference: 'q1',
          position: 1,
          questionType: 'mcq_multiple',
          optionCount: 4,
          selectedOptions: ['a', 'b'],
          markedForReview: true,
        },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('refuses more selected options than the question offers', () => {
    const result = saveAttemptAnswersSchema.safeParse({
      answers: [
        {
          questionReference: 'q1',
          position: 1,
          questionType: 'mcq_multiple',
          optionCount: 2,
          selectedOptions: ['a', 'b', 'c'],
          markedForReview: false,
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('refuses an invalid position, reference or option count', () => {
    const base = {
      questionReference: 'q1',
      position: 1,
      questionType: 'mcq_single' as const,
      optionCount: 4,
      selectedOptions: ['a'],
      markedForReview: false,
    };
    expect(
      saveAttemptAnswersSchema.safeParse({ answers: [{ ...base, position: 0 }] }).success,
    ).toBe(false);
    expect(
      saveAttemptAnswersSchema.safeParse({ answers: [{ ...base, questionReference: '' }] }).success,
    ).toBe(false);
    expect(
      saveAttemptAnswersSchema.safeParse({ answers: [{ ...base, optionCount: 1 }] }).success,
    ).toBe(false);
    expect(
      saveAttemptAnswersSchema.safeParse({ answers: [{ ...base, optionCount: 11 }] }).success,
    ).toBe(false);
  });
});
