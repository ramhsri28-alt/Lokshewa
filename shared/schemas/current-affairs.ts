import { z } from 'zod';

const language = z.enum(['ne', 'en']);
const region = z.enum(['nepal', 'international', 'official']);
const sourceType = z.enum(['news', 'technology', 'science', 'official']);
const status = z.enum(['enabled', 'disabled', 'archived']);
const category = z.enum([
  'nepal_governance',
  'economy_development',
  'international_affairs',
  'science_technology',
  'environment_disasters',
  'education_health_society',
  'important_events',
  'uncategorized',
]);

export const createNewsSourceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  feedUrl: z.string().trim().min(8).max(2048),
  siteUrl: z.string().trim().max(2048).optional().nullable(),
  language: language.default('en'),
  region: region.default('international'),
  sourceType: sourceType.default('news'),
  status: status.default('disabled'),
  priority: z.number().int().min(1).max(9999).default(100),
});

export const updateNewsSourceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  feedUrl: z.string().trim().min(8).max(2048).optional(),
  siteUrl: z.string().trim().max(2048).optional().nullable(),
  language: language.optional(),
  region: region.optional(),
  sourceType: sourceType.optional(),
  status: status.optional(),
  priority: z.number().int().min(1).max(9999).optional(),
});

export const reorderNewsSourcesSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
});

export const validateFeedSchema = z.object({
  feedUrl: z.string().trim().min(8).max(2048),
});

export const newsListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: category.optional(),
  language: language.optional(),
  sourceId: z.string().uuid().optional(),
  from: z.string().max(30).optional(),
  to: z.string().max(30).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

export const enrichArticleSchema = z.object({
  articleIds: z.array(z.string().uuid()).min(1).max(12),
});

export const enrichBatchSchema = z.object({
  limit: z.coerce.number().int().min(1).max(5).default(3),
});

export const bookmarkArticleSchema = z.object({
  articleId: z.string().uuid(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const archiveArticlesSchema = z.object({
  olderThanDays: z.coerce.number().int().min(30).max(3650).default(180),
});

export const digestQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
});

export const setArticleTopicSchema = z.object({
  syllabusTopicId: z.string().uuid().nullable(),
});
