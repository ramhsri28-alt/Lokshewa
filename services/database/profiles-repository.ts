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
  themePreference: 'light' | 'dark' | 'system';
  examDate: string | null;
  studyHoursPerDay: number | null;
  dailyQuestionTarget: number | null;
  onboardingCompletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PreferencesRow {
  user_id: string;
  preferred_language: string;
  timezone: string;
  theme_preference: string | null;
  exam_date: string | null;
  study_hours_per_day: number | null;
  daily_question_target: number | null;
  onboarding_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

const PREFERENCE_COLUMNS =
  'user_id, preferred_language, timezone, theme_preference, exam_date, study_hours_per_day, daily_question_target, onboarding_completed_at, created_at, updated_at';

function toPreferences(row: PreferencesRow): UserPreferencesRecord {
  return {
    userId: row.user_id,
    preferredLanguage: row.preferred_language === 'en' ? 'en' : 'ne',
    timezone: row.timezone,
    themePreference: row.theme_preference === 'dark' || row.theme_preference === 'light' ? row.theme_preference : 'system',
    examDate: row.exam_date,
    studyHoursPerDay: row.study_hours_per_day,
    dailyQuestionTarget: row.daily_question_target,
    onboardingCompletedAt: row.onboarding_completed_at,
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
  values: { preferredLanguage: Language; timezone: string; themePreference?: 'light' | 'dark' | 'system' },
): Promise<ApiResult<UserPreferencesRecord>> {
  const update: Record<string, unknown> = {
    preferred_language: values.preferredLanguage,
    timezone: values.timezone,
  };
  if (values.themePreference) update.theme_preference = values.themePreference;
  const { data, error } = await client
    .from('user_preferences')
    .update(update)
    .eq('user_id', userId)
    .select(PREFERENCE_COLUMNS)
    .single<PreferencesRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toPreferences(data), error: null };
}

export async function updateOnboarding(
  client: SupabaseClient,
  userId: string,
  values: {
    examDate: string | null;
    studyHoursPerDay: number | null;
    dailyQuestionTarget: number | null;
    preferredLanguage?: Language;
    timezone?: string;
    completed: boolean;
  },
): Promise<ApiResult<UserPreferencesRecord>> {
  const update: Record<string, unknown> = {
    exam_date: values.examDate,
    study_hours_per_day: values.studyHoursPerDay,
    daily_question_target: values.dailyQuestionTarget,
    onboarding_completed_at: values.completed ? new Date().toISOString() : null,
  };
  if (values.preferredLanguage) update.preferred_language = values.preferredLanguage;
  if (values.timezone) update.timezone = values.timezone;

  const { data, error } = await client
    .from('user_preferences')
    .update(update)
    .eq('user_id', userId)
    .select(PREFERENCE_COLUMNS)
    .single<PreferencesRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toPreferences(data), error: null };
}
