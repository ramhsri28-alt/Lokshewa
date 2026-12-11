import type { ApiError, ApiErrorCode } from '@shared/types/api';

/**
 * The value shared by a form and its server action.
 * `message` is always safe to show.
 */
export interface FormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  code?: ApiErrorCode;
  details?: Record<string, string[]>;
}

export const initialFormState: FormState = { status: 'idle' };

export function toFormState(error: ApiError): FormState {
  return {
    status: 'error',
    message: error.message,
    code: error.code,
    ...(error.details ? { details: error.details } : {}),
  };
}

/** Shown when Supabase is not configured yet. Never leaks a value. */
export const CONFIG_ERROR_STATE: FormState = {
  status: 'error',
  code: 'config_error',
  message:
    'The server is not configured yet. Add the Supabase values to apps/web/.env.local. See docs/setup/local-development.md.',
};
