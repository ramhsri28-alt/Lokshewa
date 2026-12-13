import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type { NewsSource } from '../../shared/types/current-affairs';
import {
  getNewsSource,
  insertNewsSource,
  isAppOwner,
  listNewsSources,
  updateNewsSource,
} from '../../services/database/news-repository';
import { canonicalizeUrl, parseSafeUrl } from './url-security';

/**
 * Owner-only source management.
 *
 * Every function checks the owner on the server first. Hiding a control in
 * the page is not a check. A normal signed-in user gets a clear 403 from
 * every write here, and the database policy refuses the row change too.
 */

export interface SourceInput {
  name: string;
  feedUrl: string;
  siteUrl?: string | null;
  language: 'ne' | 'en';
  region: NewsSource['region'];
  sourceType: NewsSource['sourceType'];
  status?: NewsSource['status'];
  priority?: number;
}

const forbidden = (): ApiResult<never> => ({
  data: null,
  error: { code: 'forbidden', message: 'Only the account owner can manage news sources.' },
});

async function requireOwner(supabase: SupabaseClient): Promise<ApiResult<true>> {
  const owner = await isAppOwner(supabase);
  if (owner.error) return { data: null, error: owner.error };
  if (!owner.data) return forbidden();
  return { data: true, error: null };
}

function normaliseFeedUrl(raw: string): string | null {
  const url = parseSafeUrl(raw);
  if (!url) return null;
  return canonicalizeUrl(url.toString());
}

export async function listSourcesForManagement(
  supabase: SupabaseClient,
): Promise<ApiResult<NewsSource[]>> {
  const owner = await requireOwner(supabase);
  if (owner.error) return { data: null, error: owner.error };
  return listNewsSources(supabase, { includeArchived: true });
}

export async function createSource(
  supabase: SupabaseClient,
  input: SourceInput,
): Promise<ApiResult<NewsSource>> {
  const owner = await requireOwner(supabase);
  if (owner.error) return { data: null, error: owner.error };

  const feedUrl = normaliseFeedUrl(input.feedUrl);
  if (!feedUrl) {
    return {
      data: null,
      error: { code: 'invalid_input', message: 'The feed address must be a safe http or https address.' },
    };
  }
  let siteUrl: string | null = null;
  if (input.siteUrl) {
    const parsed = parseSafeUrl(input.siteUrl);
    if (!parsed) {
      return {
        data: null,
        error: { code: 'invalid_input', message: 'The site address must be a safe http or https address.' },
      };
    }
    siteUrl = parsed.toString();
  }

  const existing = await listNewsSources(supabase, { includeArchived: true });
  if (existing.data?.some((source) => source.feedUrl === feedUrl)) {
    return {
      data: null,
      error: { code: 'conflict', message: 'A source with this feed address already exists.' },
    };
  }

  return insertNewsSource(supabase, {
    name: input.name.trim(),
    feedUrl,
    siteUrl,
    language: input.language,
    region: input.region,
    sourceType: input.sourceType,
    status: input.status ?? 'disabled',
    priority: input.priority ?? 100,
  });
}

export async function updateSource(
  supabase: SupabaseClient,
  sourceId: string,
  patch: Partial<SourceInput>,
): Promise<ApiResult<NewsSource>> {
  const owner = await requireOwner(supabase);
  if (owner.error) return { data: null, error: owner.error };

  const current = await getNewsSource(supabase, sourceId);
  if (current.error || !current.data) {
    return {
      data: null,
      error: current.error ?? { code: 'not_found', message: 'That source was not found.' },
    };
  }

  const rowPatch: Parameters<typeof updateNewsSource>[2] = {};
  if (patch.name !== undefined) rowPatch.name = patch.name.trim();
  if (patch.feedUrl !== undefined) {
    const feedUrl = normaliseFeedUrl(patch.feedUrl);
    if (!feedUrl) {
      return {
        data: null,
        error: { code: 'invalid_input', message: 'The feed address must be a safe http or https address.' },
      };
    }
    if (feedUrl !== current.data.feedUrl) {
      const existing = await listNewsSources(supabase, { includeArchived: true });
      if (existing.data?.some((source) => source.id !== sourceId && source.feedUrl === feedUrl)) {
        return {
          data: null,
          error: { code: 'conflict', message: 'A source with this feed address already exists.' },
        };
      }
    }
    rowPatch.feedUrl = feedUrl;
  }
  if (patch.siteUrl !== undefined) {
    if (patch.siteUrl === null) {
      rowPatch.siteUrl = null;
    } else {
      const parsed = parseSafeUrl(patch.siteUrl);
      if (!parsed) {
        return {
          data: null,
          error: { code: 'invalid_input', message: 'The site address must be a safe http or https address.' },
        };
      }
      rowPatch.siteUrl = parsed.toString();
    }
  }
  if (patch.language !== undefined) rowPatch.language = patch.language;
  if (patch.region !== undefined) rowPatch.region = patch.region;
  if (patch.sourceType !== undefined) rowPatch.sourceType = patch.sourceType;
  if (patch.status !== undefined) rowPatch.status = patch.status;
  if (patch.priority !== undefined) rowPatch.priority = patch.priority;

  return updateNewsSource(supabase, sourceId, rowPatch);
}

export async function reorderSources(
  supabase: SupabaseClient,
  ids: string[],
): Promise<ApiResult<NewsSource[]>> {
  const owner = await requireOwner(supabase);
  if (owner.error) return { data: null, error: owner.error };

  const all = await listNewsSources(supabase, { includeArchived: true });
  if (all.error || !all.data) {
    return { data: null, error: all.error ?? { code: 'server_error', message: 'Sources could not be read.' } };
  }
  const byId = new Map(all.data.map((source) => [source.id, source]));
  const ordered = ids.filter((id) => byId.has(id));
  for (const source of all.data) {
    if (!ordered.includes(source.id)) ordered.push(source.id);
  }

  for (let index = 0; index < ordered.length; index += 1) {
    const id = ordered[index];
    if (!id) continue;
    const priority = (index + 1) * 10;
    const current = byId.get(id);
    if (current && current.priority !== priority) {
      const updated = await updateNewsSource(supabase, id, { priority });
      if (updated.error) return { data: null, error: updated.error };
    }
  }
  return listNewsSources(supabase, { includeArchived: true });
}

export { requireOwner as requireNewsOwner };
