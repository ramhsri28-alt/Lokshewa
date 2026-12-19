import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  NewsArticle,
  NewsBookmark,
  NewsCategory,
  NewsCollectionRun,
  NewsDigestCategoryCount,
  NewsListFilters,
  NewsListResult,
  NewsSource,
  NewsSourceStatus,
} from '../../shared/types/current-affairs';
import { NEWS_CATEGORIES } from '../../shared/types/current-affairs';
import { mapDatabaseError } from './errors';

/**
 * Current Affairs rows: sources, articles, runs and the refresh limit.
 *
 * Access follows the migration. Signed-in users read sources and articles.
 * Only the owner writes, and the server checks the owner again through
 * is_app_owner() before every management call, so a refused write is a clear
 * 403 rather than a silent empty result.
 */

const SOURCE_COLUMNS =
  'id, name, feed_url, site_url, language, region, source_type, status, priority, http_etag, http_last_modified, last_checked_at, last_success_at, last_status, last_error, last_duration_ms, last_entries_seen, notes, consecutive_failures, created_at, updated_at';

const ARTICLE_SELECT = `
  id, source_id, title, url, description, language, category, category_confidence,
  published_at, collected_at, cluster_id, cluster_title, archived_at, syllabus_topic_id,
  ai_summary, ai_key_facts, ai_provider, ai_model, ai_generated_at,
  news_sources ( name )
`;

interface SourceRow {
  id: string;
  name: string;
  feed_url: string;
  site_url: string | null;
  language: string;
  region: string;
  source_type: string;
  status: string;
  priority: number;
  http_etag: string | null;
  http_last_modified: string | null;
  last_checked_at: string | null;
  last_success_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_duration_ms: number | string | null;
  last_entries_seen: number | string | null;
  notes: string | null;
  consecutive_failures: number | string;
  created_at: string;
  updated_at: string;
}

interface ArticleRow {
  id: string;
  source_id: string;
  title: string;
  url: string;
  description: string | null;
  language: string;
  category: string;
  category_confidence: number | string;
  published_at: string | null;
  collected_at: string;
  cluster_id: string | null;
  cluster_title: string | null;
  archived_at: string | null;
  syllabus_topic_id: string | null;
  ai_summary: string | null;
  ai_key_facts: unknown;
  ai_provider: string | null;
  ai_model: string | null;
  ai_generated_at: string | null;
  news_sources?: { name?: string } | { name?: string }[] | null;
}

interface RunRow {
  id: string;
  started_by: string | null;
  status: string;
  sources_attempted: number | string;
  sources_succeeded: number | string;
  sources_failed: number | string;
  articles_seen: number | string;
  articles_inserted: number | string;
  articles_duplicate: number | string;
  articles_skipped: number | string;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
}

function toNumber(value: number | string | null | undefined): number {
  const parsed = typeof value === 'string' ? Number(value) : (value ?? 0);
  return Number.isFinite(parsed) ? Number(parsed) : 0;
}

function toSource(row: SourceRow): NewsSource {
  return {
    id: row.id,
    name: row.name,
    feedUrl: row.feed_url,
    siteUrl: row.site_url,
    language: row.language === 'ne' ? 'ne' : 'en',
    region: (['nepal', 'international', 'official'].includes(row.region) ? row.region : 'international') as NewsSource['region'],
    sourceType: (['news', 'technology', 'science', 'official'].includes(row.source_type)
      ? row.source_type
      : 'news') as NewsSource['sourceType'],
    status: (['enabled', 'disabled', 'archived'].includes(row.status) ? row.status : 'disabled') as NewsSourceStatus,
    priority: toNumber(row.priority),
    httpEtag: row.http_etag,
    httpLastModified: row.http_last_modified,
    lastCheckedAt: row.last_checked_at,
    lastSuccessAt: row.last_success_at,
    lastStatus: row.last_status,
    lastError: row.last_error,
    lastDurationMs: row.last_duration_ms === null ? null : toNumber(row.last_duration_ms),
    lastEntriesSeen: row.last_entries_seen === null ? null : toNumber(row.last_entries_seen),
    notes: row.notes,
    consecutiveFailures: toNumber(row.consecutive_failures),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sourceNameOf(row: ArticleRow): string {
  const joined = row.news_sources;
  if (Array.isArray(joined)) return joined[0]?.name ?? 'Unknown source';
  return joined?.name ?? 'Unknown source';
}

function toArticle(row: ArticleRow): NewsArticle {
  const facts = Array.isArray(row.ai_key_facts)
    ? row.ai_key_facts.filter((fact): fact is string => typeof fact === 'string')
    : null;
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceName: sourceNameOf(row),
    title: row.title,
    url: row.url,
    description: row.description,
    language: row.language === 'ne' ? 'ne' : 'en',
    category: row.category as NewsArticle['category'],
    categoryConfidence: toNumber(row.category_confidence),
    publishedAt: row.published_at,
    collectedAt: row.collected_at,
    clusterId: row.cluster_id,
    clusterTitle: row.cluster_title,
    archivedAt: row.archived_at,
    syllabusTopicId: row.syllabus_topic_id,
    aiSummary: row.ai_summary,
    aiKeyFacts: facts,
    aiProvider: row.ai_provider,
    aiModel: row.ai_model,
    aiGeneratedAt: row.ai_generated_at,
  };
}

function toRun(row: RunRow): NewsCollectionRun {
  return {
    id: row.id,
    startedBy: row.started_by,
    status: row.status as NewsCollectionRun['status'],
    sourcesAttempted: toNumber(row.sources_attempted),
    sourcesSucceeded: toNumber(row.sources_succeeded),
    sourcesFailed: toNumber(row.sources_failed),
    articlesSeen: toNumber(row.articles_seen),
    articlesInserted: toNumber(row.articles_inserted),
    articlesDuplicate: toNumber(row.articles_duplicate),
    articlesSkipped: toNumber(row.articles_skipped),
    errorMessage: row.error_message,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

const fail = <T>(message: string): ApiResult<T> => ({
  data: null,
  error: { code: 'server_error', message },
});

/** True when the signed-in user is the recorded project owner. */
export async function isAppOwner(supabase: SupabaseClient): Promise<ApiResult<boolean>> {
  const { data, error } = await supabase.rpc('is_app_owner');
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data === true, error: null };
}

/**
 * Pin the earliest account as the owner, once, when no owner is recorded.
 * The database refuses every other user, so calling this cannot take over an
 * owned project.
 */
export async function claimAppOwner(supabase: SupabaseClient): Promise<ApiResult<boolean>> {
  const { data, error } = await supabase.rpc('claim_app_owner');
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data === true, error: null };
}

export async function listNewsSources(
  supabase: SupabaseClient,
  options: { includeArchived?: boolean } = {},
): Promise<ApiResult<NewsSource[]>> {
  let query = supabase
    .from('news_sources')
    .select(SOURCE_COLUMNS)
    .order('priority', { ascending: true })
    .order('name', { ascending: true });
  if (!options.includeArchived) query = query.neq('status', 'archived');
  const { data, error } = await query;
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data ?? []) as SourceRow[]).map(toSource), error: null };
}

export async function listEnabledSources(
  supabase: SupabaseClient,
): Promise<ApiResult<NewsSource[]>> {
  const { data, error } = await supabase
    .from('news_sources')
    .select(SOURCE_COLUMNS)
    .eq('status', 'enabled')
    .order('priority', { ascending: true })
    .order('name', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data ?? []) as SourceRow[]).map(toSource), error: null };
}

export async function getNewsSource(
  supabase: SupabaseClient,
  sourceId: string,
): Promise<ApiResult<NewsSource>> {
  const { data, error } = await supabase
    .from('news_sources')
    .select(SOURCE_COLUMNS)
    .eq('id', sourceId)
    .maybeSingle();
  if (error) return { data: null, error: mapDatabaseError(error) };
  if (!data) return { data: null, error: { code: 'not_found', message: 'That source was not found.' } };
  return { data: toSource(data as SourceRow), error: null };
}

export interface NewSourceValues {
  name: string;
  feedUrl: string;
  siteUrl: string | null;
  language: string;
  region: string;
  sourceType: string;
  status: string;
  priority: number;
}

export async function insertNewsSource(
  supabase: SupabaseClient,
  values: NewSourceValues,
): Promise<ApiResult<NewsSource>> {
  const { data, error } = await supabase
    .from('news_sources')
    .insert({
      name: values.name,
      feed_url: values.feedUrl,
      site_url: values.siteUrl,
      language: values.language,
      region: values.region,
      source_type: values.sourceType,
      status: values.status,
      priority: values.priority,
    })
    .select(SOURCE_COLUMNS)
    .single();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: toSource(data as SourceRow), error: null };
}

export async function updateNewsSource(
  supabase: SupabaseClient,
  sourceId: string,
  patch: Partial<{
    name: string;
    feedUrl: string;
    siteUrl: string | null;
    language: string;
    region: string;
    sourceType: string;
    status: string;
    priority: number;
  }>,
): Promise<ApiResult<NewsSource>> {
  const column = (key: string, value: unknown) => {
    switch (key) {
      case 'feedUrl': return { feed_url: value };
      case 'siteUrl': return { site_url: value };
      case 'sourceType': return { source_type: value };
      default: return { [key]: value };
    }
  };
  const rowPatch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) Object.assign(rowPatch, column(key, value));
  }
  const { data, error } = await supabase
    .from('news_sources')
    .update(rowPatch)
    .eq('id', sourceId)
    .select(SOURCE_COLUMNS)
    .single();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: toSource(data as SourceRow), error: null };
}

export async function updateSourceFetchResult(
  supabase: SupabaseClient,
  update: {
    sourceId: string;
    httpEtag: string | null;
    httpLastModified: string | null;
    lastCheckedAt: string;
    lastSuccessAt: string | null;
    lastStatus: string;
    lastError: string | null;
    consecutiveFailures: number;
    lastDurationMs?: number | null;
    lastEntriesSeen?: number | null;
  },
): Promise<ApiResult<void>> {
  const detail: Record<string, unknown> = {};
  if (update.lastDurationMs !== undefined) detail.last_duration_ms = update.lastDurationMs;
  if (update.lastEntriesSeen !== undefined) detail.last_entries_seen = update.lastEntriesSeen;
  const { error } = await supabase
    .from('news_sources')
    .update({
      http_etag: update.httpEtag,
      http_last_modified: update.httpLastModified,
      last_checked_at: update.lastCheckedAt,
      last_success_at: update.lastSuccessAt,
      last_status: update.lastStatus,
      last_error: update.lastError,
      consecutive_failures: update.consecutiveFailures,
      updated_at: update.lastCheckedAt,
      ...detail,
    })
    .eq('id', update.sourceId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export interface NewArticleValues {
  sourceId: string;
  title: string;
  url: string;
  canonicalUrl: string;
  guid: string | null;
  description: string | null;
  language: string;
  category: string;
  categoryConfidence: number;
  publishedAt: string | null;
}

/** Insert only new rows. A repeat address or entry id is reported, not stored twice. */
export async function insertNewsArticles(
  supabase: SupabaseClient,
  values: NewArticleValues[],
): Promise<ApiResult<{ inserted: NewsArticle[]; duplicates: number }>> {
  if (values.length === 0) return { data: { inserted: [], duplicates: 0 }, error: null };
  const { data, error } = await supabase
    .from('news_articles')
    .upsert(
      values.map((value) => ({
        source_id: value.sourceId,
        title: value.title,
        url: value.url,
        canonical_url: value.canonicalUrl,
        guid: value.guid,
        description: value.description,
        language: value.language,
        category: value.category,
        category_confidence: value.categoryConfidence,
        published_at: value.publishedAt,
      })),
      { onConflict: 'canonical_url', ignoreDuplicates: true },
    )
    .select(ARTICLE_SELECT);
  if (error) return { data: null, error: mapDatabaseError(error) };
  const inserted = ((data ?? []) as ArticleRow[]).map(toArticle);
  return { data: { inserted, duplicates: values.length - inserted.length }, error: null };
}

export async function listRecentArticlesForClustering(
  supabase: SupabaseClient,
  sinceIso: string,
  limit = 120,
): Promise<ApiResult<Array<{ id: string; title: string; language: 'ne' | 'en'; publishedAt: string | null; canonicalUrl: string }>>> {
  const { data, error } = await supabase
    .from('news_articles')
    .select('id, title, language, published_at, url')
    .gte('published_at', sinceIso)
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) return { data: null, error: mapDatabaseError(error) };
  const rows = (data ?? []) as Array<{
    id: string; title: string; language: string; published_at: string | null; url: string;
  }>;
  return {
    data: rows.map((row) => ({
      id: row.id,
      title: row.title,
      language: row.language === 'ne' ? 'ne' : 'en',
      publishedAt: row.published_at,
      canonicalUrl: row.url,
    })),
    error: null,
  };
}

export async function assignArticleClusters(
  supabase: SupabaseClient,
  assignments: Array<{ id: string; clusterId: string; clusterTitle: string }>,
): Promise<ApiResult<void>> {
  for (const assignment of assignments) {
    const { error } = await supabase
      .from('news_articles')
      .update({ cluster_id: assignment.clusterId, cluster_title: assignment.clusterTitle })
      .eq('id', assignment.id);
    if (error) return { data: null, error: mapDatabaseError(error) };
  }
  return { data: undefined, error: null };
}

export async function listNewsArticles(
  supabase: SupabaseClient,
  filters: NewsListFilters,
): Promise<ApiResult<NewsListResult>> {
  const limit = Math.min(Math.max(filters.limit ?? 30, 1), 100);
  const offset = Math.max(filters.offset ?? 0, 0);
  let query = supabase
    .from('news_articles')
    .select(ARTICLE_SELECT, { count: 'exact' })
    .order('published_at', { ascending: false, nullsFirst: false })
    .order('collected_at', { ascending: false });

  // The bundled title search uses a safe pattern: quotes are refused by the schema.
  if (filters.query && filters.query.trim().length > 0) {
    const safe = filters.query.replace(/[%_,()]/g, ' ').trim();
    if (safe.length > 0) {
      query = query.or(`title.ilike.%${safe}%,description.ilike.%${safe}%`);
    }
  }
  if (!filters.includeArchived) query = query.is('archived_at', null);
  if (filters.category) query = query.eq('category', filters.category);
  if (filters.language) query = query.eq('language', filters.language);
  if (filters.sourceId) query = query.eq('source_id', filters.sourceId);
  if (filters.fromDate) query = query.gte('published_at', `${filters.fromDate}T00:00:00.000Z`);
  if (filters.toDate) query = query.lte('published_at', `${filters.toDate}T23:59:59.999Z`);

  query = query.range(offset, offset + limit - 1);
  const { data, error, count } = await query;
  if (error) return { data: null, error: mapDatabaseError(error) };
  return {
    data: {
      articles: ((data ?? []) as ArticleRow[]).map(toArticle),
      total: count ?? (data?.length ?? 0),
      limit,
      offset,
    },
    error: null,
  };
}

export async function getNewsArticle(
  supabase: SupabaseClient,
  articleId: string,
): Promise<ApiResult<NewsArticle>> {
  const { data, error } = await supabase
    .from('news_articles')
    .select(ARTICLE_SELECT)
    .eq('id', articleId)
    .maybeSingle();
  if (error) return { data: null, error: mapDatabaseError(error) };
  if (!data) return { data: null, error: { code: 'not_found', message: 'That article was not found.' } };
  return { data: toArticle(data as ArticleRow), error: null };
}

export async function updateArticleAiSummary(
  supabase: SupabaseClient,
  update: {
    articleId: string;
    summary: string;
    keyFacts: string[];
    provider: string;
    model: string | null;
    generatedAt: string;
  },
): Promise<ApiResult<void>> {
  const { error } = await supabase
    .from('news_articles')
    .update({
      ai_summary: update.summary,
      ai_key_facts: update.keyFacts,
      ai_provider: update.provider,
      ai_model: update.model,
      ai_generated_at: update.generatedAt,
      updated_at: update.generatedAt,
    })
    .eq('id', update.articleId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export async function startCollectionRun(
  supabase: SupabaseClient,
  startedBy: string | null,
): Promise<ApiResult<NewsCollectionRun>> {
  const { data, error } = await supabase
    .from('news_collection_runs')
    .insert({ started_by: startedBy, status: 'running' })
    .select('*')
    .single();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: toRun(data as RunRow), error: null };
}

export async function finishCollectionRun(
  supabase: SupabaseClient,
  runId: string,
  patch: {
    status: string;
    sourcesAttempted: number;
    sourcesSucceeded: number;
    sourcesFailed: number;
    articlesSeen: number;
    articlesInserted: number;
    articlesDuplicate: number;
    articlesSkipped: number;
    errorMessage: string | null;
    finishedAt: string;
  },
): Promise<ApiResult<void>> {
  const { error } = await supabase
    .from('news_collection_runs')
    .update({
      status: patch.status,
      sources_attempted: patch.sourcesAttempted,
      sources_succeeded: patch.sourcesSucceeded,
      sources_failed: patch.sourcesFailed,
      articles_seen: patch.articlesSeen,
      articles_inserted: patch.articlesInserted,
      articles_duplicate: patch.articlesDuplicate,
      articles_skipped: patch.articlesSkipped,
      error_message: patch.errorMessage,
      finished_at: patch.finishedAt,
    })
    .eq('id', runId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export async function latestRunningRun(
  supabase: SupabaseClient,
  sinceIso: string,
): Promise<ApiResult<NewsCollectionRun | null>> {
  const { data, error } = await supabase
    .from('news_collection_runs')
    .select('*')
    .eq('status', 'running')
    .gte('started_at', sinceIso)
    .order('started_at', { ascending: false })
    .limit(1);
  if (error) return { data: null, error: mapDatabaseError(error) };
  const row = ((data ?? []) as RunRow[])[0];
  return { data: row ? toRun(row) : null, error: null };
}

export async function listRecentRuns(
  supabase: SupabaseClient,
  limit = 10,
): Promise<ApiResult<NewsCollectionRun[]>> {
  const { data, error } = await supabase
    .from('news_collection_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data ?? []) as RunRow[]).map(toRun), error: null };
}

export interface RefreshSlot {
  allowed: boolean;
  hits: number;
  limit: number;
}

/**
 * Take one refresh slot for the signed-in owner. The database function
 * refuses any other user id, and a failure is an error, never an allowance.
 */
export async function consumeRefreshSlot(
  supabase: SupabaseClient,
  userId: string,
  windowStartIso: string,
  limit: number,
): Promise<ApiResult<RefreshSlot>> {
  const { data, error } = await supabase.rpc('consume_news_refresh', {
    p_user_id: userId,
    p_window_start: windowStartIso,
    p_limit: limit,
  });
  if (error) return { data: null, error: mapDatabaseError(error) };
  const row = (Array.isArray(data) ? data[0] : data) as
    | { allowed?: boolean; hits?: number; limit?: number }
    | null
    | undefined;
  if (!row || typeof row.allowed !== 'boolean') {
    return fail<RefreshSlot>('The refresh limit could not be checked.');
  }
  return {
    data: { allowed: row.allowed, hits: Number(row.hits ?? 0), limit: Number(row.limit ?? limit) },
    error: null,
  };
}

export function windowStartFor(nowMs: number, windowMs: number): string {
  return new Date(Math.floor(nowMs / windowMs) * windowMs).toISOString();
}

/** The last run that actually collected articles or confirmed no change. */
export async function latestSuccessfulRun(
  supabase: SupabaseClient,
): Promise<ApiResult<NewsCollectionRun | null>> {
  const { data, error } = await supabase
    .from('news_collection_runs')
    .select('*')
    .in('status', ['completed', 'partial'])
    .order('finished_at', { ascending: false, nullsFirst: false })
    .limit(1);
  if (error) return { data: null, error: mapDatabaseError(error) };
  const row = ((data ?? []) as RunRow[])[0];
  return { data: row ? toRun(row) : null, error: null };
}

/**
 * Retention: mark older articles archived. Rows and links are kept, and the
 * default list stops showing them. Returns how many rows changed.
 */
export async function archiveNewsArticlesBefore(
  supabase: SupabaseClient,
  beforeIso: string,
  archivedAtIso: string,
): Promise<ApiResult<number>> {
  const { data, error } = await supabase
    .from('news_articles')
    .update({ archived_at: archivedAtIso, updated_at: archivedAtIso })
    .lt('published_at', beforeIso)
    .is('archived_at', null)
    .select('id');
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data ?? []) as Array<{ id: string }>).length, error: null };
}

/** Optional manual syllabus link. Null clears it. */
export async function setArticleSyllabusTopic(
  supabase: SupabaseClient,
  articleId: string,
  topicId: string | null,
): Promise<ApiResult<void>> {
  const { error } = await supabase
    .from('news_articles')
    .update({ syllabus_topic_id: topicId, updated_at: new Date().toISOString() })
    .eq('id', articleId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

/** Bookmarks of one user. The policy refuses another user's rows anyway. */
export async function listBookmarks(
  supabase: SupabaseClient,
  userId: string,
): Promise<ApiResult<NewsBookmark[]>> {
  const { data, error } = await supabase
    .from('news_bookmarks')
    .select('article_id, note, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) return { data: null, error: mapDatabaseError(error) };
  const rows = (data ?? []) as Array<{ article_id: string; note: string | null; created_at: string }>;
  return {
    data: rows.map((row) => ({ articleId: row.article_id, note: row.note, createdAt: row.created_at })),
    error: null,
  };
}

export async function addBookmark(
  supabase: SupabaseClient,
  userId: string,
  articleId: string,
  note: string | null,
): Promise<ApiResult<void>> {
  const { error } = await supabase
    .from('news_bookmarks')
    .upsert(
      { user_id: userId, article_id: articleId, note },
      { onConflict: 'user_id,article_id' },
    );
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export async function removeBookmark(
  supabase: SupabaseClient,
  userId: string,
  articleId: string,
): Promise<ApiResult<void>> {
  const { error } = await supabase
    .from('news_bookmarks')
    .delete()
    .eq('user_id', userId)
    .eq('article_id', articleId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

/** Newest articles that have no AI summary and are not archived. */
export async function listUnenrichedArticles(
  supabase: SupabaseClient,
  limit: number,
): Promise<ApiResult<Array<{ id: string; title: string }>>> {
  const { data, error } = await supabase
    .from('news_articles')
    .select('id, title')
    .is('ai_summary', null)
    .is('archived_at', null)
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return {
    data: ((data ?? []) as Array<{ id: string; title: string }>).map((row) => ({ id: row.id, title: row.title })),
    error: null,
  };
}

/** How many articles carry an AI summary. Used as a simple cost counter. */
export async function countAiSummaries(supabase: SupabaseClient): Promise<ApiResult<number>> {
  const { count, error } = await supabase
    .from('news_articles')
    .select('id', { count: 'exact', head: true })
    .not('ai_summary', 'is', null);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: count ?? 0, error: null };
}

/** Per-category counts inside a date window. Eight small count queries. */
export async function countArticlesByCategory(
  supabase: SupabaseClient,
  fromIso: string,
  toIso: string,
): Promise<ApiResult<NewsDigestCategoryCount[]>> {
  const counts: NewsDigestCategoryCount[] = [];
  for (const category of NEWS_CATEGORIES) {
    const { count, error } = await supabase
      .from('news_articles')
      .select('id', { count: 'exact', head: true })
      .eq('category', category.value as NewsCategory)
      .is('archived_at', null)
      .gte('published_at', fromIso)
      .lte('published_at', toIso);
    if (error) return { data: null, error: mapDatabaseError(error) };
    counts.push({ category: category.value as NewsCategory, count: count ?? 0 });
  }
  return { data: counts, error: null };
}

export interface DailyQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface DailyQuizRecord {
  userId: string;
  quizDate: string;
  questions: DailyQuizQuestion[];
  createdAt: string;
}

interface DailyQuizRow {
  id: string;
  user_id: string;
  quiz_date: string;
  questions: unknown;
  created_at: string;
}

export async function getDailyQuiz(
  client: SupabaseClient,
  userId: string,
  quizDate: string,
): Promise<ApiResult<DailyQuizRecord | null>> {
  const { data, error } = await client
    .from('current_affairs_daily_quizzes')
    .select('id, user_id, quiz_date, questions, created_at')
    .eq('user_id', userId)
    .eq('quiz_date', quizDate)
    .maybeSingle<DailyQuizRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  if (!data) return { data: null, error: null };
  return {
    data: {
      userId: data.user_id,
      quizDate: data.quiz_date,
      questions: Array.isArray(data.questions) ? (data.questions as DailyQuizQuestion[]) : [],
      createdAt: data.created_at,
    },
    error: null,
  };
}

export async function insertDailyQuiz(
  client: SupabaseClient,
  userId: string,
  quizDate: string,
  questions: DailyQuizQuestion[],
): Promise<ApiResult<DailyQuizRecord>> {
  const { data, error } = await client
    .from('current_affairs_daily_quizzes')
    .insert({ user_id: userId, quiz_date: quizDate, questions })
    .select('id, user_id, quiz_date, questions, created_at')
    .single<DailyQuizRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return {
    data: {
      userId: data.user_id,
      quizDate: data.quiz_date,
      questions: Array.isArray(data.questions) ? (data.questions as DailyQuizQuestion[]) : [],
      createdAt: data.created_at,
    },
    error: null,
  };
}
