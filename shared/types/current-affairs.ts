/** Domain types for Current Affairs (Stage 6). No framework imports. */

export type NewsLanguage = 'ne' | 'en';
export type NewsRegion = 'nepal' | 'international' | 'official';
export type NewsSourceType = 'news' | 'technology' | 'science' | 'official';
export type NewsSourceStatus = 'enabled' | 'disabled' | 'archived';

export type NewsCategory =
  | 'nepal_governance'
  | 'economy_development'
  | 'international_affairs'
  | 'science_technology'
  | 'environment_disasters'
  | 'education_health_society'
  | 'important_events'
  | 'uncategorized';

export interface NewsCategoryMeta {
  value: NewsCategory;
  label: string;
}

export const NEWS_CATEGORIES: readonly NewsCategoryMeta[] = [
  { value: 'nepal_governance', label: 'Nepal & Governance' },
  { value: 'economy_development', label: 'Economy & Development' },
  { value: 'international_affairs', label: 'International Affairs' },
  { value: 'science_technology', label: 'Science & Technology' },
  { value: 'environment_disasters', label: 'Environment & Disasters' },
  { value: 'education_health_society', label: 'Education, Health & Society' },
  { value: 'important_events', label: 'Important Events' },
  { value: 'uncategorized', label: 'Uncategorized' },
] as const;

/** A source health level derived from its last results. Never stored. */
export type NewsSourceHealth = 'healthy' | 'degraded' | 'failing' | 'untested' | 'inactive';

export interface NewsSource {
  id: string;
  name: string;
  feedUrl: string;
  siteUrl: string | null;
  language: NewsLanguage;
  region: NewsRegion;
  sourceType: NewsSourceType;
  status: NewsSourceStatus;
  priority: number;
  httpEtag: string | null;
  httpLastModified: string | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  lastEntriesSeen: number | null;
  notes: string | null;
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
}

export interface NewsArticle {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  description: string | null;
  language: NewsLanguage;
  category: NewsCategory;
  categoryConfidence: number;
  publishedAt: string | null;
  collectedAt: string;
  clusterId: string | null;
  clusterTitle: string | null;
  archivedAt: string | null;
  syllabusTopicId: string | null;
  aiSummary: string | null;
  aiKeyFacts: string[] | null;
  aiProvider: string | null;
  aiModel: string | null;
  aiGeneratedAt: string | null;
}

export type NewsRunStatus = 'running' | 'completed' | 'failed' | 'partial';

export interface NewsCollectionRun {
  id: string;
  startedBy: string | null;
  status: NewsRunStatus;
  sourcesAttempted: number;
  sourcesSucceeded: number;
  sourcesFailed: number;
  articlesSeen: number;
  articlesInserted: number;
  articlesDuplicate: number;
  articlesSkipped: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface NewsListFilters {
  query?: string;
  category?: NewsCategory;
  language?: NewsLanguage;
  sourceId?: string;
  fromDate?: string;
  toDate?: string;
  /** Archived articles are left out unless asked for. */
  includeArchived?: boolean;
  limit?: number;
  offset?: number;
}

export interface NewsListResult {
  articles: NewsArticle[];
  total: number;
  limit: number;
  offset: number;
}

export interface SourceFetchOutcome {
  sourceId: string;
  status: 'ok' | 'not_modified' | 'failed';
  httpStatus: number | null;
  entriesSeen: number;
  inserted: number;
  duplicates: number;
  skipped: number;
  error: string | null;
  durationMs: number;
}

export interface CollectionReport {
  runId: string | null;
  status: NewsRunStatus;
  sourcesAttempted: number;
  sourcesSucceeded: number;
  sourcesFailed: number;
  articlesSeen: number;
  articlesInserted: number;
  articlesDuplicate: number;
  articlesSkipped: number;
  outcomes: SourceFetchOutcome[];
}

export interface FeedEntry {
  title: string;
  url: string;
  guid: string | null;
  description: string | null;
  publishedAt: string | null;
  language: string | null;
}

export interface NewsBookmark {
  articleId: string;
  note: string | null;
  createdAt: string;
}

export interface NewsDigestCategoryCount {
  category: NewsCategory;
  count: number;
}

export interface NewsDigest {
  days: number;
  from: string;
  to: string;
  total: number;
  categories: NewsDigestCategoryCount[];
  topArticles: NewsArticle[];
}

export interface ClassificationResult {
  category: NewsCategory;
  confidence: number;
  scores: Partial<Record<NewsCategory, number>>;
}
