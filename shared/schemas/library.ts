import { z } from 'zod';
import {
  CHAPTER_ORIGINS,
  DOCUMENT_FORMATS,
  GENERATION_SOURCES,
  LIBRARY_LIMITS,
  MAPPING_STATUSES,
  NOTE_KINDS,
  NOTE_LANGUAGES,
  NOTE_STATUSES,
} from '../constants/library';

/** Input contracts for the document and note API. No file bytes here. */

const title = z.string().trim().min(1).max(LIBRARY_LIMITS.titleMaxLength);

export const documentStatusFilterSchema = z.enum([
  'uploaded',
  'queued',
  'processing',
  'partially_processed',
  'completed',
  'failed',
  'deletion_pending',
  'deleted',
]);

export const updateDocumentSchema = z
  .object({
    title: title.optional(),
    description: z
      .string()
      .trim()
      .max(LIBRARY_LIMITS.descriptionMaxLength)
      .nullable()
      .optional(),
    syllabusTopicId: z.string().uuid().nullable().optional(),
    syllabusMappingStatus: z.enum(MAPPING_STATUSES).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Give at least one field to change.',
  });

export const pageCountLimit = z.number().int().min(1).max(LIBRARY_LIMITS.pageCountMax);

export const processDocumentSchema = z
  .object({
    pageStart: pageCountLimit.optional(),
    pageEnd: pageCountLimit.optional(),
    retryFailedOnly: z.boolean().default(false),
  })
  .refine((value) => value.pageStart === undefined || value.pageEnd === undefined || value.pageEnd >= value.pageStart, {
    message: 'The last page must not be before the first page.',
    path: ['pageEnd'],
  });

export const pageCorrectionSchema = z.object({
  textContent: z.string().max(LIBRARY_LIMITS.pageTextMaxLength),
});

export const createChapterSchema = z
  .object({
    title,
    pageStart: pageCountLimit,
    pageEnd: pageCountLimit,
    origin: z.enum(CHAPTER_ORIGINS).default('manual'),
    syllabusTopicId: z.string().uuid().nullable().optional(),
  })
  .refine((value) => value.pageEnd >= value.pageStart, {
    message: 'The last page must not be before the first page.',
    path: ['pageEnd'],
  });

export const updateChapterSchema = z
  .object({
    title: title.optional(),
    pageStart: pageCountLimit.optional(),
    pageEnd: pageCountLimit.optional(),
    status: z.enum(['suggested', 'confirmed']).optional(),
    syllabusTopicId: z.string().uuid().nullable().optional(),
    syllabusMappingStatus: z.enum(MAPPING_STATUSES).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Give at least one field to change.',
  });

export const createDocumentSectionSchema = z
  .object({
    title,
    pageStart: pageCountLimit,
    pageEnd: pageCountLimit,
    position: z.number().int().min(1).max(200).optional(),
  })
  .refine((value) => value.pageEnd >= value.pageStart, {
    message: 'The last page must not be before the first page.',
    path: ['pageEnd'],
  });

export const updateDocumentSectionSchema = z
  .object({
    title: title.optional(),
    pageStart: pageCountLimit.optional(),
    pageEnd: pageCountLimit.optional(),
    position: z.number().int().min(1).max(200).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Give at least one field to change.',
  });

export const noteKindSchema = z.enum(NOTE_KINDS);

export const createNoteSchema = z.object({
  documentId: z.string().uuid().nullable().default(null),
  chapterId: z.string().uuid().nullable().default(null),
  sectionId: z.string().uuid().nullable().default(null),
  kind: noteKindSchema.default('freeform'),
  title,
  body: z.string().max(LIBRARY_LIMITS.noteBodyMaxLength).default(''),
  language: z.enum(NOTE_LANGUAGES).default('ne'),
  generationSource: z.enum(GENERATION_SOURCES).default('manual'),
  sourcePages: z
    .array(
      z.object({
        pageNumber: pageCountLimit,
        chapterId: z.string().uuid().nullable().default(null),
        excerpt: z.string().trim().max(LIBRARY_LIMITS.excerptMaxLength).nullable().default(null),
      }),
    )
    .max(200)
    .default([]),
  syllabusTopicId: z.string().uuid().nullable().default(null),
});

export const updateNoteSchema = z
  .object({
    title: title.optional(),
    body: z.string().max(LIBRARY_LIMITS.noteBodyMaxLength).optional(),
    language: z.enum(NOTE_LANGUAGES).optional(),
    kind: noteKindSchema.optional(),
    sourcePages: z
      .array(
        z.object({
          pageNumber: pageCountLimit,
          chapterId: z.string().uuid().nullable().default(null),
          excerpt: z.string().trim().max(LIBRARY_LIMITS.excerptMaxLength).nullable().default(null),
        }),
      )
      .max(200)
      .optional(),
    syllabusTopicId: z.string().uuid().nullable().optional(),
    syllabusMappingStatus: z.enum(MAPPING_STATUSES).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Give at least one field to change.',
  });

export const noteStatusSchema = z.enum(NOTE_STATUSES);

export const changeNoteStatusSchema = z.object({
  status: noteStatusSchema,
});

export const documentFormatSchema = z.enum(DOCUMENT_FORMATS);

export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type ProcessDocumentInput = z.infer<typeof processDocumentSchema>;
export type CreateChapterInput = z.infer<typeof createChapterSchema>;
export type UpdateChapterInput = z.infer<typeof updateChapterSchema>;
export type CreateDocumentSectionInput = z.infer<typeof createDocumentSectionSchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
export type NoteSourceInput = CreateNoteInput['sourcePages'][number];
