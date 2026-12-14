import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { mapDatabaseError } from './errors';

/**
 * Owner-only AI provider settings.
 *
 * One row per owner account in `ai_owner_settings`. Row-level security
 * refuses every other user, and no API route returns the key. Server code
 * reads the row here only. `describe()` never includes the key or base URL.
 */

export interface AiOwnerSettings {
  userId: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  createdAt: string;
  updatedAt: string;
}

const COLUMNS = 'user_id, base_url, model, api_key, created_at, updated_at';

interface SettingsRow {
  user_id: string;
  base_url: string;
  model: string;
  api_key: string;
  created_at: string;
  updated_at: string;
}

function toSettings(row: SettingsRow): AiOwnerSettings {
  return {
    userId: row.user_id,
    baseUrl: row.base_url,
    model: row.model,
    apiKey: row.api_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The owner's saved settings, or null when none exist. Server use only. */
export async function getAiOwnerSettings(
  supabase: SupabaseClient,
  userId: string,
): Promise<ApiResult<AiOwnerSettings | null>> {
  const { data, error } = await supabase
    .from('ai_owner_settings')
    .select(COLUMNS)
    .eq('user_id', userId)
    .maybeSingle<SettingsRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toSettings(data) : null, error: null };
}

/** Save or replace the owner's settings. RLS refuses a non-owner write. */
export async function saveAiOwnerSettings(
  supabase: SupabaseClient,
  userId: string,
  values: { baseUrl: string; model: string; apiKey: string },
): Promise<ApiResult<AiOwnerSettings>> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('ai_owner_settings')
    .upsert(
      [
        {
          user_id: userId,
          base_url: values.baseUrl,
          model: values.model,
          api_key: values.apiKey,
          updated_at: now,
        },
      ],
      { onConflict: 'user_id' },
    )
    .select(COLUMNS)
    .single<SettingsRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toSettings(data), error: null };
}

/** Remove the owner's saved settings. RLS refuses a non-owner delete. */
export async function deleteAiOwnerSettings(
  supabase: SupabaseClient,
  userId: string,
): Promise<ApiResult<void>> {
  const { error } = await supabase
    .from('ai_owner_settings')
    .delete()
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}
