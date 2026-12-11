'use server';

import { redirect } from 'next/navigation';
import { ConfigError, getPublicEnv, getServerEnv } from '@services/config/env';
import { evaluateRegistration } from '@services/config/registration';
import {
  exchangeCodeForSession,
  requestPasswordReset,
  signInWithGoogle,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  updatePassword,
  verifyEmailToken,
} from '@services/authentication/auth-service';
import { safeRedirectPath } from '@services/authentication/safe-redirect';
import {
  newPasswordSchema,
  passwordResetRequestSchema,
  signInSchema,
  signUpSchema,
  toFieldErrors,
} from '@shared/schemas/auth';
import { ROUTES } from '@shared/constants/app';
import { CONFIG_ERROR_STATE, type FormState } from '@/lib/form-state';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * Server actions for authentication.
 * A page or a client form calls these. They validate, call the auth service and
 * return a safe form state. No Supabase call happens in a component.
 */

function stringValue(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function configFailure(error: unknown): FormState | null {
  if (error instanceof ConfigError) return CONFIG_ERROR_STATE;
  return null;
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({
    email: stringValue(formData, 'email') ?? '',
    password: stringValue(formData, 'password') ?? '',
  });
  if (!parsed.success) {
    return {
      status: 'error',
      code: 'invalid_input',
      message: 'Check the form values and try again.',
      details: toFieldErrors(parsed.error),
    };
  }

  let next: string;
  try {
    const supabase = await createServerSupabaseClient();
    const result = await signInWithPassword(supabase, parsed.data);
    if (result.error) {
      return {
        status: 'error',
        code: result.error.code,
        message: result.error.message,
        ...(result.error.details ? { details: result.error.details } : {}),
      };
    }
    next = safeRedirectPath(stringValue(formData, 'next'), ROUTES.dashboard);
  } catch (error) {
    const failure = configFailure(error);
    if (failure) return failure;
    return { status: 'error', code: 'server_error', message: 'Sign-in failed. Try again.' };
  }

  redirect(next);
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    email: stringValue(formData, 'email') ?? '',
    password: stringValue(formData, 'password') ?? '',
    displayName: stringValue(formData, 'displayName'),
    inviteCode: stringValue(formData, 'inviteCode'),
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
    const serverEnv = getServerEnv();
    const decision = evaluateRegistration({
      mode: serverEnv.registrationMode,
      configuredInviteCode: serverEnv.inviteCode,
      suppliedInviteCode: parsed.data.inviteCode,
    });

    if (!decision.allowed) {
      if (decision.reason === 'invite_code_required') {
        return {
          status: 'error',
          code: 'invalid_input',
          message: 'This project is invite-only. Enter the invite code.',
          details: { inviteCode: ['An invite code is required.'] },
        };
      }
      if (decision.reason === 'invite_code_invalid') {
        return {
          status: 'error',
          code: 'invalid_input',
          message: 'That invite code is not valid.',
          details: { inviteCode: ['That invite code is not valid.'] },
        };
      }
      return {
        status: 'error',
        code: 'registration_closed',
        message:
          'New accounts are turned off. The owner account is created in the Supabase dashboard. See docs/setup/registration-policy.md.',
      };
    }

    const publicEnv = getPublicEnv();
    const supabase = await createServerSupabaseClient();
    const result = await signUpWithPassword(supabase, parsed.data, { appUrl: publicEnv.appUrl });
    if (result.error) {
      return {
        status: 'error',
        code: result.error.code,
        message: result.error.message,
        ...(result.error.details ? { details: result.error.details } : {}),
      };
    }

    return {
      status: 'success',
      message: result.data.needsEmailConfirmation
        ? 'Account created. Check your email for the confirmation link, then sign in.'
        : 'Account created. You can open the dashboard.',
    };
  } catch (error) {
    const failure = configFailure(error);
    if (failure) return failure;
    return { status: 'error', code: 'server_error', message: 'Sign-up failed. Try again.' };
  }
}

export async function googleSignInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let url: string;
  try {
    const publicEnv = getPublicEnv();
    if (!publicEnv.googleEnabled) {
      return {
        status: 'error',
        code: 'provider_not_configured',
        message: 'Google sign-in is turned off. Set NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true after configuring it.',
      };
    }
    const next = safeRedirectPath(stringValue(formData, 'next'), ROUTES.dashboard);
    const supabase = await createServerSupabaseClient();
    const result = await signInWithGoogle(supabase, { appUrl: publicEnv.appUrl }, next);
    if (result.error) {
      return { status: 'error', code: result.error.code, message: result.error.message };
    }
    url = result.data.url;
  } catch (error) {
    const failure = configFailure(error);
    if (failure) return failure;
    return { status: 'error', code: 'server_error', message: 'Google sign-in failed. Try again.' };
  }

  redirect(url);
}

export async function requestPasswordResetAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = passwordResetRequestSchema.safeParse({
    email: stringValue(formData, 'email') ?? '',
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
    const publicEnv = getPublicEnv();
    const supabase = await createServerSupabaseClient();
    const result = await requestPasswordReset(supabase, parsed.data, { appUrl: publicEnv.appUrl });
    if (result.error) {
      return { status: 'error', code: result.error.code, message: result.error.message };
    }
    return {
      status: 'success',
      message:
        'If that email has an account, a reset link is on its way. Check the inbox and the spam folder.',
    };
  } catch (error) {
    const failure = configFailure(error);
    if (failure) return failure;
    return { status: 'error', code: 'server_error', message: 'The reset request failed. Try again.' };
  }
}

export async function setNewPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: stringValue(formData, 'password') ?? '',
  });
  if (!parsed.success) {
    return {
      status: 'error',
      code: 'invalid_input',
      message: 'Check the form values and try again.',
      details: toFieldErrors(parsed.error),
    };
  }
  if (parsed.data.password !== stringValue(formData, 'confirmPassword')) {
    return {
      status: 'error',
      code: 'invalid_input',
      message: 'The two passwords are different.',
      details: { confirmPassword: ['Enter the same password again.'] },
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data: claims } = await supabase.auth.getClaims();
    if (!claims?.claims?.sub) {
      return {
        status: 'error',
        code: 'unauthenticated',
        message: 'This reset link is not valid any more. Request a new one.',
      };
    }
    const result = await updatePassword(supabase, parsed.data);
    if (result.error) {
      return { status: 'error', code: result.error.code, message: result.error.message };
    }
    return { status: 'success', message: 'Password changed. Open the dashboard.' };
  } catch (error) {
    const failure = configFailure(error);
    if (failure) return failure;
    return { status: 'error', code: 'server_error', message: 'The password change failed. Try again.' };
  }
}

export async function signOutAction(): Promise<void> {
  try {
    const supabase = await createServerSupabaseClient();
    await signOut(supabase);
  } catch {
    // Sign out is best effort; the redirect still clears the page.
  }
  redirect(ROUTES.home);
}

/** Used by /auth/callback only. Returns a redirect target, never markup. */
export async function finishAuthLink(params: {
  code?: string;
  tokenHash?: string;
  type?: string;
  next?: string;
}): Promise<string> {
  const fallback = ROUTES.dashboard;
  const next = safeRedirectPath(params.next, fallback);

  try {
    const supabase = await createServerSupabaseClient();

    if (params.code) {
      const result = await exchangeCodeForSession(supabase, params.code);
      if (result.error) return `${ROUTES.login}?auth_error=link_invalid`;
      return next;
    }

    if (params.tokenHash && params.type) {
      const allowed = ['signup', 'recovery', 'email', 'email_change', 'invite'] as const;
      const type = allowed.find((value) => value === params.type);
      if (!type) return `${ROUTES.login}?auth_error=link_invalid`;
      const result = await verifyEmailToken(supabase, params.tokenHash, type);
      if (result.error) return `${ROUTES.login}?auth_error=link_invalid`;
      return next;
    }

    return `${ROUTES.login}?auth_error=link_invalid`;
  } catch (error) {
    if (error instanceof ConfigError) return `${ROUTES.login}?auth_error=config`;
    return `${ROUTES.login}?auth_error=link_invalid`;
  }
}
