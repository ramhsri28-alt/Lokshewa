import { z } from 'zod';
import { PAPER_CODES } from '../constants/examination';
import { EXAMINATION_LIMITS } from '../constants/examination';

/** Input contracts for the examination API. */

export const paperCodeSchema = z.enum(PAPER_CODES, { message: 'Choose Paper I, Paper II or Paper III.' });

export const createAttemptSchema = z.object({
  paperCode: paperCodeSchema,
});

export const attemptAnswerSchema = z
  .object({
    questionReference: z.string().trim().min(1).max(200),
    position: z.number().int().min(1).max(EXAMINATION_LIMITS.totalQuestionsMax),
    questionType: z.enum(['mcq_single', 'mcq_multiple']).default('mcq_single'),
    optionCount: z
      .number()
      .int()
      .min(EXAMINATION_LIMITS.optionCountMin)
      .max(EXAMINATION_LIMITS.optionCountMax)
      .nullable()
      .default(null),
    selectedOptions: z
      .array(z.string().trim().min(1).max(16))
      .max(EXAMINATION_LIMITS.optionCountMax)
      .default([]),
    markedForReview: z.boolean().default(false),
  })
  .refine(
    (answer) => answer.questionType !== 'mcq_single' || answer.selectedOptions.length <= 1,
    { message: 'A single-answer question takes at most one selected option.', path: ['selectedOptions'] },
  )
  .refine(
    (answer) => answer.optionCount === null || answer.selectedOptions.length <= answer.optionCount,
    { message: 'More options were selected than the question offers.', path: ['selectedOptions'] },
  );

export const saveAttemptAnswersSchema = z.object({
  answers: z.array(attemptAnswerSchema).max(EXAMINATION_LIMITS.totalQuestionsMax),
});

export type CreateAttemptInput = z.infer<typeof createAttemptSchema>;
export type AttemptAnswerInput = z.infer<typeof attemptAnswerSchema>;
export type SaveAttemptAnswersInput = z.infer<typeof saveAttemptAnswersSchema>;
