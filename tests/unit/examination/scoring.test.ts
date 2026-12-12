import { describe, expect, it } from 'vitest';
import {
  evaluateResponse,
  hasPassed,
  summarizeScore,
} from '../../../modules/examination/scoring';

/**
 * Negative marking is a configuration value. The fixtures below use made-up
 * numbers on purpose; no official Nayab Subba value is assumed anywhere.
 */
describe('scoring', () => {
  it('awards the configured marks for a correct answer', () => {
    expect(evaluateResponse({ correct: true, answered: true }, 2, 0.5)).toBe(2);
  });

  it('subtracts the configured penalty for a wrong answer', () => {
    expect(evaluateResponse({ correct: false, answered: true }, 2, 0.5)).toBe(-0.5);
  });

  it('does not penalise an unanswered question', () => {
    expect(evaluateResponse({ correct: false, answered: false }, 2, 0.5)).toBe(0);
  });

  it('supports a zero penalty', () => {
    const summary = summarizeScore({
      marksPerQuestion: 1,
      negativeMarksPerWrongAnswer: 0,
      responses: [
        { correct: true, answered: true },
        { correct: false, answered: true },
        { correct: false, answered: false },
      ],
    });
    expect(summary.score).toBe(1);
    expect(summary.correct).toBe(1);
    expect(summary.wrong).toBe(1);
    expect(summary.unanswered).toBe(1);
  });

  it('adds a configurable penalty without assuming a value', () => {
    const summary = summarizeScore({
      marksPerQuestion: 4,
      negativeMarksPerWrongAnswer: 1.25,
      responses: [
        { correct: true, answered: true },
        { correct: false, answered: true },
        { correct: false, answered: true },
      ],
    });
    expect(summary.score).toBe(1.5);
    expect(summary.maxScore).toBe(12);
    expect(summary.isNegative).toBe(false);
  });

  it('reports a negative raw score instead of hiding it', () => {
    const summary = summarizeScore({
      marksPerQuestion: 1,
      negativeMarksPerWrongAnswer: 0.5,
      responses: [
        { correct: false, answered: true },
        { correct: false, answered: true },
      ],
    });
    expect(summary.score).toBe(-1);
    expect(summary.isNegative).toBe(true);
  });

  it('counts an empty attempt as zero', () => {
    const summary = summarizeScore({
      marksPerQuestion: 1,
      negativeMarksPerWrongAnswer: 0.25,
      responses: [],
    });
    expect(summary).toMatchObject({ score: 0, maxScore: 0, correct: 0, wrong: 0, unanswered: 0 });
  });

  it('compares against an optional passing threshold', () => {
    expect(hasPassed(50, null)).toBeNull();
    expect(hasPassed(50, 40)).toBe(true);
    expect(hasPassed(10, 40)).toBe(false);
  });

  it('refuses an impossible scoring rule', () => {
    expect(() =>
      summarizeScore({ marksPerQuestion: 0, negativeMarksPerWrongAnswer: 0, responses: [] }),
    ).toThrow();
    expect(() =>
      summarizeScore({ marksPerQuestion: 1, negativeMarksPerWrongAnswer: -1, responses: [] }),
    ).toThrow();
  });
});
