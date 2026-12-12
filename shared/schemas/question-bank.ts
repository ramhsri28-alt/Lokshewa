import { z } from 'zod';
import {
  PRACTICE_MODES,
  QUESTION_DIFFICULTIES,
  QUESTION_LIMITS,
  QUESTION_MAPPING_STATUSES,
  QUESTION_SOURCE_TYPES,
} from '../constants/question-bank';

/** Input contracts for the question-bank and practice API. */

const id = z.string().uuid();

const optionText = z.string().trim().min(1).max(QUESTION_LIMITS.optionTextMaxLength);

const correctPosition = z.number().int().min(1).max(QUESTION_LIMITS.optionsMax);

const sourceInput = z.object({
  documentId: id.nullable().default(null),
  documentChapterId: id.nullable().default(null),
  pageNumber: z.number().int().min(1).max(5000).nullable().default(null),
  pageEnd: z.number().int().min(1).max(5000).nullable().default(null),
  excerpt: z.string().trim().max(QUESTION_LIMITS.excerptMaxLength).nullable().default(null),
  sourceType: z.enum(QUESTION_SOURCE_TYPES).default('document'),
});

const questionBody = {
  paperId: id,
  subjectId: id.nullable().default(null),
  chapterId: id.nullable().default(null),
  topicId: id.nullable().default(null),
  sourceDocumentId: id.nullable().default(null),
  sourceChapterId: id.nullable().default(null),
  questionType: z.literal('mcq_single').default('mcq_single'),
  stem: z.string().trim().min(QUESTION_LIMITS.stemMinLength).max(QUESTION_LIMITS.stemMaxLength),
  explanation: z
    .string()
    .trim()
    .max(QUESTION_LIMITS.explanationMaxLength)
    .nullable()
    .default(null),
  difficulty: z.enum(QUESTION_DIFFICULTIES).default('unknown'),
  options: z
    .array(z.object({ text: optionText }))
    .min(QUESTION_LIMITS.optionsMin)
    .max(QUESTION_LIMITS.optionsMax),
  correctPositions: z.array(correctPosition).min(1).max(1),
  sources: z.array(sourceInput).max(QUESTION_LIMITS.sourcesMax).default([]),
  tags: z
    .array(z.string().trim().min(1).max(QUESTION_LIMITS.tagMaxLength))
    .max(QUESTION_LIMITS.tagsMax)
    .default([]),
  syllabusMappingStatus: z.enum(QUESTION_MAPPING_STATUSES).default('unmapped'),
};

export const createQuestionSchema = z
  .object(questionBody)
  .refine(
    (value) => value.correctPositions.every((position) => position <= value.options.length),
    { message: 'The correct option must be one of the options.', path: ['correctPositions'] },
  )
  .refine(
    (value) =>
      value.syllabusMappingStatus === 'unmapped' || value.topicId !== null,
    { message: 'Choose a topic, or set the mapping to unmapped.', path: ['topicId'] },
  );

export const updateQuestionSchema = z
  .object({
    paperId: id.optional(),
    subjectId: id.nullable().optional(),
    chapterId: id.nullable().optional(),
    topicId: id.nullable().optional(),
    sourceDocumentId: id.nullable().optional(),
    sourceChapterId: id.nullable().optional(),
    stem: questionBody.stem.optional(),
    explanation: z
      .string()
      .trim()
      .max(QUESTION_LIMITS.explanationMaxLength)
      .nullable()
      .optional(),
    difficulty: z.enum(QUESTION_DIFFICULTIES).optional(),
    options: questionBody.options.optional(),
    correctPositions: questionBody.correctPositions.optional(),
    sources: z.array(sourceInput).max(QUESTION_LIMITS.sourcesMax).optional(),
    tags: z
      .array(z.string().trim().min(1).max(QUESTION_LIMITS.tagMaxLength))
      .max(QUESTION_LIMITS.tagsMax)
      .optional(),
    syllabusMappingStatus: z.enum(QUESTION_MAPPING_STATUSES).optional(),
    changeNote: z.string().trim().max(500).nullable().default(null),
  })
  .refine(
    (value) => Object.keys(value).some((key) => key !== 'changeNote'),
    { message: 'Give at least one field to change.' },
  );

export const questionStatusSchema = z.enum([
  'draft',
  'needs_review',
  'approved',
  'rejected',
  'archived',
]);

export const changeQuestionStatusSchema = z.object({
  status: questionStatusSchema,
  reason: z.string().trim().max(1000).nullable().default(null),
});

export const questionFilterSchema = z.object({
  paperId: id.optional(),
  subjectId: id.optional(),
  chapterId: id.optional(),
  topicId: id.optional(),
  status: questionStatusSchema.optional(),
  difficulty: z.enum(QUESTION_DIFFICULTIES).optional(),
  documentId: id.optional(),
  tag: z.string().trim().max(QUESTION_LIMITS.tagMaxLength).optional(),
  search: z.string().trim().max(200).optional(),
  unmappedOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

const practiceBase = {
  paperId: id,
  count: z.number().int().min(1).max(QUESTION_LIMITS.questionCountMax).optional(),
  randomizeQuestions: z.boolean().default(false),
  randomizeOptions: z.boolean().default(false),
  /** Personal practice marking. Never an official value. */
  marksPerQuestion: z.number().min(0.01).max(QUESTION_LIMITS.marksPerQuestionMax).optional(),
  negativeMarks: z.number().min(0).max(QUESTION_LIMITS.negativeMarksMax).optional(),
};

export const startPracticeSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('topic_practice'),
    ...practiceBase,
    subjectId: id.nullable().default(null),
    chapterId: id.nullable().default(null),
    topicId: id.nullable().default(null),
    documentId: id.nullable().default(null),
  }),
  z.object({
    mode: z.literal('subject_test'),
    ...practiceBase,
    subjectId: id,
    timeLimitMinutes: z
      .number()
      .int()
      .min(1)
      .max(QUESTION_LIMITS.timeLimitMinutesMax)
      .nullable()
      .default(null),
  }),
  z.object({
    mode: z.literal('exam_simulation'),
    paperId: id,
  }),
]);

export const practiceAnswerSchema = z.object({
  questionReference: z.string().trim().min(1).max(200),
  position: z.number().int().min(1).max(QUESTION_LIMITS.questionCountMax),
  selectedOptions: z.array(z.string().trim().min(1).max(16)).max(1).default([]),
  markedForReview: z.boolean().default(false),
});

export const savePracticeAnswersSchema = z.object({
  answers: z.array(practiceAnswerSchema).max(QUESTION_LIMITS.questionCountMax),
});

export const checkPracticeAnswerSchema = z.object({
  questionReference: z.string().trim().min(1).max(200),
});

export const generateQuestionsSchema = z.object({
  paperId: id,
  documentId: id,
  chapterId: id.nullable().default(null),
  pageNumbers: z.array(z.number().int().min(1).max(5000)).min(1).max(200),
  count: z.number().int().min(1).max(20).default(5),
  language: z.enum(['ne', 'en']).default('ne'),
  difficulty: z.enum(QUESTION_DIFFICULTIES).optional(),
});

export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;
export type QuestionFilterInput = z.infer<typeof questionFilterSchema>;
export type StartPracticeInput = z.infer<typeof startPracticeSchema>;
export type PracticeAnswerInput = z.infer<typeof practiceAnswerSchema>;
export type GenerateQuestionsInput = z.infer<typeof generateQuestionsSchema>;
