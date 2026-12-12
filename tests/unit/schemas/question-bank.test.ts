import { describe, expect, it } from 'vitest';
import {
  changeQuestionStatusSchema,
  createQuestionSchema,
  generateQuestionsSchema,
  practiceAnswerSchema,
  savePracticeAnswersSchema,
  startPracticeSchema,
  updateQuestionSchema,
} from '@shared/schemas/question-bank';

const paperId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';
const subjectId = '33333333-3333-4333-8333-333333333333';
const topicId = '44444444-4444-4444-8444-444444444444';

const question = {
  paperId,
  stem: 'Which body prepares the annual budget of the Government of Nepal?',
  options: [{ text: 'Ministry of Finance' }, { text: 'Parliament' }, { text: 'Supreme Court' }],
  correctPositions: [1],
};

describe('question schemas', () => {
  it('accepts a single-answer question and applies defaults', () => {
    const parsed = createQuestionSchema.safeParse(question);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.questionType).toBe('mcq_single');
    expect(parsed.data.syllabusMappingStatus).toBe('unmapped');
    expect(parsed.data.tags).toEqual([]);
    expect(parsed.data.sources).toEqual([]);
  });

  it('refuses two correct options', () => {
    const parsed = createQuestionSchema.safeParse({
      ...question,
      correctPositions: [1, 2],
    });
    expect(parsed.success).toBe(false);
  });

  it('refuses a correct position outside the options', () => {
    const parsed = createQuestionSchema.safeParse({ ...question, correctPositions: [5] });
    expect(parsed.success).toBe(false);
  });

  it('needs a topic before the mapping can leave unmapped', () => {
    const parsed = createQuestionSchema.safeParse({
      ...question,
      syllabusMappingStatus: 'confirmed',
    });
    expect(parsed.success).toBe(false);
    expect(
      createQuestionSchema.safeParse({
        ...question,
        topicId,
        syllabusMappingStatus: 'confirmed',
      }).success,
    ).toBe(true);
  });

  it('never accepts unsupported question types', () => {
    expect(
      createQuestionSchema.safeParse({ ...question, questionType: 'essay' }).success,
    ).toBe(false);
  });

  it('needs at least one field to change', () => {
    expect(updateQuestionSchema.safeParse({}).success).toBe(false);
    expect(updateQuestionSchema.safeParse({ stem: 'A changed question text' }).success).toBe(true);
  });

  it('allows only the five status values', () => {
    expect(changeQuestionStatusSchema.safeParse({ status: 'approved' }).success).toBe(true);
    expect(changeQuestionStatusSchema.safeParse({ status: 'published' }).success).toBe(false);
  });
});

describe('practice schemas', () => {
  it('starts a topic practice without any syllabus mapping', () => {
    const parsed = startPracticeSchema.safeParse({ mode: 'topic_practice', paperId });
    expect(parsed.success).toBe(true);
  });

  it('needs a subject for a subject test', () => {
    expect(startPracticeSchema.safeParse({ mode: 'subject_test', paperId }).success).toBe(false);
    expect(
      startPracticeSchema.safeParse({ mode: 'subject_test', paperId, subjectId }).success,
    ).toBe(true);
  });

  it('keeps a simulation to the paper only', () => {
    const parsed = startPracticeSchema.safeParse({
      mode: 'exam_simulation',
      paperId,
      count: 5,
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect('count' in parsed.data).toBe(false);
  });

  it('takes one option at most for a single-answer question', () => {
    const base = { questionReference: 'q1', position: 1 };
    expect(practiceAnswerSchema.safeParse(base).success).toBe(true);
    expect(
      practiceAnswerSchema.safeParse({ ...base, selectedOptions: ['1'] }).success,
    ).toBe(true);
    expect(
      practiceAnswerSchema.safeParse({ ...base, selectedOptions: ['1', '2'] }).success,
    ).toBe(false);
  });

  it('accepts an empty answer that clears a selection', () => {
    expect(
      savePracticeAnswersSchema.safeParse({
        answers: [{ questionReference: 'q1', position: 1, selectedOptions: [], markedForReview: true }],
      }).success,
    ).toBe(true);
  });
});

describe('generation schema', () => {
  it('needs at least one page and a real count', () => {
    expect(
      generateQuestionsSchema.safeParse({ paperId, documentId, pageNumbers: [] }).success,
    ).toBe(false);
    expect(
      generateQuestionsSchema.safeParse({ paperId, documentId, pageNumbers: [1] }).success,
    ).toBe(true);
    expect(
      generateQuestionsSchema.safeParse({
        paperId,
        documentId,
        pageNumbers: [1],
        count: 50,
      }).success,
    ).toBe(false);
  });
});
