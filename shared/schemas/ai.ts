import { z } from 'zod';
import {
  AI_LIMITS,
  AI_MEMORY_CATEGORIES,
  AI_MEMORY_STATUSES,
} from '../constants/ai';

/** Input contracts for the AI study companion API. */

const id = z.string().uuid();

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(AI_LIMITS.messageMaxLength),
  conversationId: id.nullable().default(null),
  /** Optional focus: use one upload library document. */
  documentId: id.nullable().default(null),
  language: z.enum(['ne', 'en']).default('en'),
});

export const createMemorySchema = z.object({
  category: z.enum(AI_MEMORY_CATEGORIES),
  content: z.string().trim().min(3).max(AI_LIMITS.memoryMaxLength),
  sourceReference: z
    .string()
    .trim()
    .max(AI_LIMITS.memoryReferenceMaxLength)
    .nullable()
    .default(null),
  sourceDocumentId: id.nullable().default(null),
  /** The user typed it, so it is not an AI assumption. */
  verified: z.boolean().default(true),
});

export const updateMemorySchema = z
  .object({
    content: z.string().trim().min(3).max(AI_LIMITS.memoryMaxLength).optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    status: z.enum(AI_MEMORY_STATUSES).optional(),
    sourceReference: z
      .string()
      .trim()
      .max(AI_LIMITS.memoryReferenceMaxLength)
      .nullable()
      .optional(),
    verified: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Give at least one field to change.',
  });

export const draftQuestionsSchema = z.object({
  documentId: id.nullable().default(null),
  topic: z.string().trim().min(2).max(200),
  count: z.number().int().min(1).max(AI_LIMITS.generatedQuestionsMax).default(3),
  language: z.enum(['ne', 'en']).default('en'),
});

export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
export type CreateMemoryInput = z.infer<typeof createMemorySchema>;
export type UpdateMemoryInput = z.infer<typeof updateMemorySchema>;
export type DraftQuestionsInput = z.infer<typeof draftQuestionsSchema>;
