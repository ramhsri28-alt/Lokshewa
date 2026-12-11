import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import {
  newPasswordSchema,
  passwordResetRequestSchema,
  signInSchema,
  signUpSchema,
  toFieldErrors,
  type NewPasswordInput,
  type PasswordResetRequestInput,
  type SignInInput,
  type SignUpInput,
} from '../../shared/schemas/auth';
import { mapAuthError } from './errors';

/**
 * Authentication operations, all valid input and all safe errors.
 * This is the only place that calls `supabase.auth`.
 * Components never call Supabase directly.
 */

function ok(): ApiResult<null> {
  return { data: null, error: null };
}

function fail(error: ApiError): { data: null; error: ApiError } {
  return { data: null, error };
}

function invalid(error: { issues: { path: PropertyKey[]; message: string }[] }): ApiError {
  return {
    code: 'invalid_input',
    message: 'Check the form values and try again.',
    details: toFieldErrors(error as never),
  };
}

export interface AuthContext {
  /** Absolute URL of the app, used for email links. */
  appUrl: string;
}

export async function signInWithPassword(
  client: SupabaseClient,
  input: SignInInput,
): Promise<ApiResult<{ requiresEmailConfirmation: false }>> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return fail(invalid(parsed.error));

  const { error } = await client.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) return fail(mapAuthError(error));
  return { data: { requiresEmailConfirmation: false }, error: null };
}

export async function signUpWithPassword(
  client: SupabaseClient,
  input: SignUpInput,
  context: AuthContext,
): Promise<ApiResult<{ needsEmailConfirmation: boolean }>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return fail(invalid(parsed.error));

  const { data, error } = await client.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${context.appUrl}/auth/callback?next=/dashboard`,
      data: parsed.data.displayName ? { display_name: parsed.data.displayName } : {},
    },
  });
  if (error) return fail(mapAuthError(error));

  // Supabase returns a user with no session when email confirmation is on.
  return {
    data: { needsEmailConfirmation: !data.session },
    error: null,
  };
}

export async function signOut(client: SupabaseClient): Promise<ApiResult<null>> {
  const { error } = await client.auth.signOut();
  if (error) return fail(mapAuthError(error));
  return ok();
}

export async function requestPasswordReset(
  client: SupabaseClient,
  input: PasswordResetRequestInput,
  context: AuthContext,
): Promise<ApiResult<null>> {
  const parsed = passwordResetRequestSchema.safeParse(input);
  if (!parsed.success) return fail(invalid(parsed.error));

  const { error } = await client.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${context.appUrl}/auth/callback?next=/reset-password/new`,
  });
  // A missing account and a rate limit both come back here. Report a rate limit;
  // otherwise answer with success so the form never reveals which emails exist.
  if (error) {
    const mapped = mapAuthError(error);
    if (mapped.code === 'rate_limited') return fail(mapped);
    if (mapped.code === 'invalid_input') return fail(mapped);
  }
  return ok();
}

export async function updatePassword(
  client: SupabaseClient,
  input: NewPasswordInput,
): Promise<ApiResult<null>> {
  const parsed = newPasswordSchema.safeParse(input);
  if (!parsed.success) return fail(invalid(parsed.error));

  const { error } = await client.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(mapAuthError(error));
  return ok();
}

export async function signInWithGoogle(
  client: SupabaseClient,
  context: AuthContext,
  nextPath: string,
): Promise<ApiResult<{ url: string }>> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${context.appUrl}/auth/callback?next=${encodeURIComponent(nextPath)}`,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) return fail(mapAuthError(error));
  if (!data.url) {
    return fail({
      code: 'provider_not_configured',
      message: 'Google sign-in is not configured for this project yet.',
    });
  }
  return { data: { url: data.url }, error: null };
}

/** Finish the PKCE exchange for an email link or an OAuth callback. */
export async function exchangeCodeForSession(
  client: SupabaseClient,
  code: string,
): Promise<ApiResult<null>> {
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) return fail(mapAuthError(error));
  return ok();
}

/** Finish an email link that carries `token_hash` instead of `code`. */
export async function verifyEmailToken(
  client: SupabaseClient,
  tokenHash: string,
  type: 'signup' | 'recovery' | 'email' | 'email_change' | 'invite',
): Promise<ApiResult<null>> {
  const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) return fail(mapAuthError(error));
  return ok();
}
