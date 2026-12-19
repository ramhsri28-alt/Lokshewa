'use server';

import { revalidatePath } from 'next/cache';
import { ConfigError } from '@services/config/env';
import {
  getAiOwnerSettings,
  saveAiOwnerSettings,
} from '@services/database/ai-settings-repository';
import { aiOwnerSettingsSchema } from '@shared/schemas/ai-settings';
import { updateProfileDisplayName, updatePreferences, updateOnboarding } from '@services/database/profiles-repository';
import { isAppOwner } from '@services/database/news-repository';
import { fetchOpenAiModels } from '@services/ai/model-list';
import { aiProviderPresetById } from '@shared/constants/ai-providers';
import { settingsUpdateSchema, onboardingSchema } from '@shared/schemas/preferences';
import { toFieldErrors } from '@shared/schemas/auth';
import { ROUTES, DEFAULT_TIMEZONE } from '@shared/constants/app';
import { CONFIG_ERROR_STATE, type FormState } from '@/lib/form-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * Save display name and preferences for the signed-in user.
 * The user id comes from the verified session, never from the form.
 */
export async function updateSettingsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(ROUTES.settings);

  const parsed = settingsUpdateSchema.safeParse({
    displayName: (formData.get('displayName') ?? '').toString().trim(),
    preferredLanguage: (formData.get('preferredLanguage') ?? '').toString(),
    timezone: (formData.get('timezone') ?? '').toString().trim(),
    themePreference: (formData.get('themePreference') ?? 'system').toString(),
  });

  if (!parsed.success) {
    return {
      status: 'error',
      code: 'invalid_input',
      message: 'Check the form values and try again.',
      details: toFieldErrors(parsed.error),
    };
  }

  try {
    const supabase = await createServerSupabaseClient();

    const profileResult = await updateProfileDisplayName(supabase, user.id, parsed.data.displayName);
    if (profileResult.error) {
      return { status: 'error', code: profileResult.error.code, message: profileResult.error.message };
    }

    const preferencesResult = await updatePreferences(supabase, user.id, {
      preferredLanguage: parsed.data.preferredLanguage,
      timezone: parsed.data.timezone,
      themePreference: parsed.data.themePreference,
    });
    if (preferencesResult.error) {
      return {
        status: 'error',
        code: preferencesResult.error.code,
        message: preferencesResult.error.message,
      };
    }

    revalidatePath(ROUTES.settings);
    revalidatePath(ROUTES.dashboard);
    return { status: 'success', message: 'Saved.' };
  } catch (error) {
    if (error instanceof ConfigError) return CONFIG_ERROR_STATE;
    return { status: 'error', code: 'server_error', message: 'Saving failed. Try again.' };
  }
}

/**
 * Save the owner AI provider settings. Owner only.
 *
 * The user id comes from the verified session, never from the form.
 * The key is never returned to the browser. An empty key field keeps the
 * previously saved key when one exists.
 */
export async function saveAiProviderAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(ROUTES.settings);

  try {
    const supabase = await createServerSupabaseClient();

    const owner = await isAppOwner(supabase);
    if (owner.error) {
      return { status: 'error', code: owner.error.code, message: owner.error.message };
    }
    if (!owner.data) {
      return {
        status: 'error',
        code: 'forbidden',
        message: 'Only the owner account can save AI settings.',
      };
    }

    const rawKey = (formData.get('apiKey') ?? '').toString().trim();
    let apiKey = rawKey;
    if (!apiKey) {
      const existing = await getAiOwnerSettings(supabase, user.id);
      if (existing.error) {
        return { status: 'error', code: existing.error.code, message: existing.error.message };
      }
      apiKey = existing.data?.apiKey ?? '';
    }

    const parsed = aiOwnerSettingsSchema.safeParse({
      baseUrl: (formData.get('baseUrl') ?? '').toString().trim(),
      model: (formData.get('model') ?? '').toString().trim(),
      apiKey,
    });

    if (!parsed.success) {
      return {
        status: 'error',
        code: 'invalid_input',
        message: 'Check the form values and try again.',
        details: toFieldErrors(parsed.error),
      };
    }

    const saved = await saveAiOwnerSettings(supabase, user.id, parsed.data);
    if (saved.error) {
      return { status: 'error', code: saved.error.code, message: saved.error.message };
    }

    revalidatePath(ROUTES.settings);
    return { status: 'success', message: 'AI settings saved. The AI will use them now.' };
  } catch (error) {
    if (error instanceof ConfigError) return CONFIG_ERROR_STATE;
    return { status: 'error', code: 'server_error', message: 'Saving failed. Try again.' };
  }
}

/**
 * Load the model list for a provider. Owner only.
 *
 * The key may be empty; in that case the previously saved key is used.
 * The key is never returned to the browser and never logged.
 */
export async function fetchAiModelsAction(
  providerId: string,
  apiKey: string,
): Promise<{ models: { id: string; name: string }[]; error?: string }> {
  try {
    const user = await requireUser(ROUTES.settings);
    const supabase = await createServerSupabaseClient();

    const owner = await isAppOwner(supabase);
    if (owner.error || !owner.data) {
      return { models: [], error: 'Only the owner account can load models.' };
    }

    const preset = aiProviderPresetById(providerId);
    if (!preset) {
      return { models: [], error: 'Unknown provider.' };
    }

    let key = apiKey.trim();
    if (!key) {
      const existing = await getAiOwnerSettings(supabase, user.id);
      if (existing.error) {
        return { models: [], error: 'Could not read saved settings.' };
      }
      key = existing.data?.apiKey ?? '';
    }

    const result = await fetchOpenAiModels({
      baseUrl: preset.baseUrl,
      apiKey: key,
    });
    return { models: result.models, error: result.error };
  } catch (error) {
    if (error instanceof ConfigError) {
      return { models: [], error: 'Server is not configured yet.' };
    }
    return { models: [], error: 'Loading models failed. Try again.' };
  }
}

/**
 * Save onboarding answers for the signed-in user.
 */
export async function saveOnboardingAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(ROUTES.dashboard);

  const parsed = onboardingSchema.safeParse({
    examDate: (formData.get('examDate') ?? '').toString().trim(),
    studyHoursPerDay: (formData.get('studyHoursPerDay') ?? '').toString().trim(),
    dailyQuestionTarget: (formData.get('dailyQuestionTarget') ?? '').toString().trim(),
    preferredLanguage: (formData.get('preferredLanguage') ?? '').toString(),
    timezone: (formData.get('timezone') ?? DEFAULT_TIMEZONE).toString().trim(),
  });

  if (!parsed.success) {
    return {
      status: 'error',
      code: 'invalid_input',
      message: 'Check the form values and try again.',
      details: toFieldErrors(parsed.error),
    };
  }

  try {
    const supabase = await createServerSupabaseClient();

    const preferencesResult = await updatePreferences(supabase, user.id, {
      preferredLanguage: parsed.data.preferredLanguage,
      timezone: parsed.data.timezone,
    });
    if (preferencesResult.error) {
      return {
        status: 'error',
        code: preferencesResult.error.code,
        message: preferencesResult.error.message,
      };
    }

    const onboardingResult = await updateOnboarding(supabase, user.id, {
      examDate: parsed.data.examDate,
      studyHoursPerDay: parsed.data.studyHoursPerDay,
      dailyQuestionTarget: parsed.data.dailyQuestionTarget,
      preferredLanguage: parsed.data.preferredLanguage,
      timezone: parsed.data.timezone,
      completed: true,
    });
    if (onboardingResult.error) {
      return {
        status: 'error',
        code: onboardingResult.error.code,
        message: onboardingResult.error.message,
      };
    }

    revalidatePath(ROUTES.dashboard);
    revalidatePath(ROUTES.settings);
    return { status: 'success', message: 'Onboarding saved.' };
  } catch (error) {
    if (error instanceof ConfigError) return CONFIG_ERROR_STATE;
    return { status: 'error', code: 'server_error', message: 'Saving failed. Try again.' };
  }
}
