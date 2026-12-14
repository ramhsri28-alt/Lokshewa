import { createLibraryFake } from '../library/fake-library-supabase';
import { FakeQuery } from '../library/fake-library-supabase';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NewsSource } from '@shared/types/current-affairs';

export const OWNER_ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';

export function makeSource(partial: Partial<NewsSource> & { id: string }): Record<string, unknown> {
  return {
    id: partial.id,
    name: partial.name ?? 'Test Source',
    feed_url: partial.feedUrl ?? 'https://example.com/feed',
    site_url: partial.siteUrl ?? 'https://example.com',
    language: partial.language ?? 'en',
    region: partial.region ?? 'international',
    source_type: partial.sourceType ?? 'news',
    status: partial.status ?? 'enabled',
    priority: partial.priority ?? 100,
    http_etag: partial.httpEtag ?? null,
    http_last_modified: partial.httpLastModified ?? null,
    last_checked_at: partial.lastCheckedAt ?? null,
    last_success_at: partial.lastSuccessAt ?? null,
    last_status: partial.lastStatus ?? null,
    last_error: partial.lastError ?? null,
    last_duration_ms: partial.lastDurationMs ?? null,
    last_entries_seen: partial.lastEntriesSeen ?? null,
    notes: partial.notes ?? null,
    consecutive_failures: partial.consecutiveFailures ?? 0,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };
}

export function makeArticle(partial: Record<string, unknown>): Record<string, unknown> {
  return {
    id: partial.id ?? 'article-1',
    source_id: partial.source_id ?? 'source-1',
    title: partial.title ?? 'A test headline about Nepal parliament',
    url: partial.url ?? 'https://example.com/story-1',
    canonical_url: partial.canonical_url ?? 'https://example.com/story-1',
    guid: partial.guid ?? null,
    description: partial.description ?? 'A short publisher description.',
    language: partial.language ?? 'en',
    category: partial.category ?? 'nepal_governance',
    category_confidence: partial.category_confidence ?? 0.8,
    published_at: partial.published_at ?? '2026-12-13T08:00:00.000Z',
    collected_at: partial.collected_at ?? '2026-12-13T09:00:00.000Z',
    cluster_id: partial.cluster_id ?? null,
    cluster_title: partial.cluster_title ?? null,
    archived_at: partial.archived_at ?? null,
    syllabus_topic_id: partial.syllabus_topic_id ?? null,
    ai_summary: partial.ai_summary ?? null,
    ai_key_facts: partial.ai_key_facts ?? null,
    ai_provider: partial.ai_provider ?? null,
    ai_model: partial.ai_model ?? null,
    ai_generated_at: partial.ai_generated_at ?? null,
    created_at: '2026-12-13T09:00:00.000Z',
    updated_at: '2026-12-13T09:00:00.000Z',
  };
}

export interface NewsFake {
  client: SupabaseClient;
  db: Record<string, Record<string, unknown>[]>;
  setOwner: (userId: string | null) => void;
}

/**
 * In-memory Supabase stand-in for Current Affairs tests. It adds the two
 * database functions the repository calls: is_app_owner and
 * consume_news_refresh. News rows are shared, so ownership is handled by
 * the owner flag, exactly like the real policies.
 */
export function createNewsFake(seed: Record<string, Record<string, unknown>[]> = {}): NewsFake {
  const base = createLibraryFake({
    news_sources: [],
    news_articles: [],
    news_collection_runs: [],
    news_refresh_limits: [],
    ...seed,
  });
  const db = base.db;
  const state = { ownerId: OWNER_ID as string | null, userId: undefined as string | undefined };

  const client = {
    from(table: string) {
      db[table] ??= [];
      return new FakeQuery(db, table);
    },
    async rpc(fn: string, args?: Record<string, unknown>) {
      if (fn === 'is_app_owner') {
        return { data: state.ownerId !== null && state.userId === state.ownerId, error: null };
      }
      if (fn === 'consume_news_refresh') {
        const userId = String(args?.p_user_id ?? '');
        const windowStart = String(args?.p_window_start ?? '');
        const limit = Number(args?.p_limit ?? 0);
        const rows = (db.news_refresh_limits ??= []);
        let row = rows.find((r) => r.user_id === userId && r.window_start === windowStart);
        if (!row) {
          row = { user_id: userId, window_start: windowStart, hits: 0, created_at: new Date().toISOString() };
          rows.push(row);
        }
        row.hits = Number(row.hits ?? 0) + 1;
        const hits = Number(row.hits);
        return { data: [{ allowed: hits <= limit, hits, limit }], error: null };
      }
      return { data: null, error: { code: 'PGRST202', message: 'function not found' } };
    },
  } as unknown as SupabaseClient;

  // Add the joined source name to article rows, like PostgREST does.
  const innerFrom = client.from.bind(client);
  (client as unknown as { from: (table: string) => FakeQuery }).from = (table: string) => {
    const query = innerFrom(table) as unknown as FakeQuery;
    if (table === 'news_articles') {
      const originalResolve = query.resolveRows.bind(query);
      (query as unknown as { resolveRows: () => Record<string, unknown>[] }).resolveRows = () => {
        const rows = originalResolve();
        const sources = db.news_sources ?? [];
        for (const row of rows) {
          const source = sources.find((s) => s.id === row.source_id);
          row.news_sources = source ? { name: source.name } : null;
        }
        return rows;
      };
    }
    return query;
  };

  const fake: NewsFake = {
    client,
    db,
    setOwner(userId) {
      state.ownerId = userId;
      state.userId = userId ?? undefined;
    },
  };
  (fake as unknown as { __state: typeof state }).__state = state;
  return fake;
}

export function asUser(fake: NewsFake, userId: string): SupabaseClient {
  const state = (fake as unknown as { __state?: { userId?: string } }).__state;
  if (state) state.userId = userId;
  return fake.client;
}
