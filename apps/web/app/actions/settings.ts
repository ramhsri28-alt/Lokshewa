'use server';

import { revalidatePath } from 'next/cache';
import { ConfigError } from '@services/config/env';
import { updateProfileDisplayName, updatePreferences } from '@services/database/profiles-repository';
import { settingsUpdateSchema } from '@shared/schemas/preferences';
import { toFieldErrors } from '@shared/schemas/auth';
import { ROUTES } from '@shared/constants/app';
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
