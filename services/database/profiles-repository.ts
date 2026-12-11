import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type { Language, Profile } from '../../shared/types/profile';
import { mapDatabaseError } from './errors';

/**
 * Profiles: one row per authenticated user.
 * Row-level security limits every query to the signed-in user.
 */

interface ProfileRow {
  id: string;
  display_name: string | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'id, display_name, created_at, updated_at';

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    displayName: row.display_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getProfile(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<Profile | null>> {
  const { data, error } = await client
    .from('profiles')
    .select(COLUMNS)
    .eq('id', userId)
    .maybeSingle<ProfileRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toProfile(data) : null, error: null };
}

export async function updateProfileDisplayName(
  client: SupabaseClient,
  userId: string,
  displayName: string,
): Promise<ApiResult<Profile>> {
  const { data, error } = await client
    .from('profiles')
    .update({ display_name: displayName.length > 0 ? displayName : null })
    .eq('id', userId)
    .select(COLUMNS)
    .single<ProfileRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toProfile(data), error: null };
}

export interface UserPreferencesRecord {
  userId: string;
  preferredLanguage: Language;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

interface PreferencesRow {
  user_id: string;
  preferred_language: string;
  timezone: string;
  created_at: string;
  updated_at: string;
}

const PREFERENCE_COLUMNS = 'user_id, preferred_language, timezone, created_at, updated_at';

function toPreferences(row: PreferencesRow): UserPreferencesRecord {
  return {
    userId: row.user_id,
    preferredLanguage: row.preferred_language === 'en' ? 'en' : 'ne',
    timezone: row.timezone,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getPreferences(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<UserPreferencesRecord | null>> {
  const { data, error } = await client
    .from('user_preferences')
    .select(PREFERENCE_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle<PreferencesRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toPreferences(data) : null, error: null };
}

export async function updatePreferences(
  client: SupabaseClient,
  userId: string,
  values: { preferredLanguage: Language; timezone: string },
): Promise<ApiResult<UserPreferencesRecord>> {
  const { data, error } = await client
    .from('user_preferences')
    .update({
      preferred_language: values.preferredLanguage,
      timezone: values.timezone,
    })
    .eq('user_id', userId)
    .select(PREFERENCE_COLUMNS)
    .single<PreferencesRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toPreferences(data), error: null };
}
