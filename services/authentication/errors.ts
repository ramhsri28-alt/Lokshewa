import type { ApiError } from '../../shared/types/api';

/**
 * Map a Supabase Auth error to the stable API error shape.
 * Safe messages only: no vendor text, no email echo, no key material.
 */
export interface AuthErrorLike {
  code?: string;
  status?: number;
  message?: string;
}

const invalidCredentials: ApiError = {
  code: 'invalid_credentials',
  message: 'The email or password is not correct.',
};

const generic: ApiError = {
  code: 'server_error',
  message: 'The authentication service is not available right now. Try again.',
};

export function mapAuthError(error: AuthErrorLike): ApiError {
  const code = error.code ?? '';
  const message = error.message ?? '';

  switch (code) {
    case 'invalid_credentials':
    case 'invalid_grant':
      return invalidCredentials;
    case 'email_not_confirmed':
      return {
        code: 'email_not_confirmed',
        message: 'Confirm your email address first. Check your inbox for the link.',
      };
    case 'user_already_exists':
    case 'email_exists':
      return {
        code: 'invalid_input',
        message: 'That email address cannot be used for a new account. Sign in or reset your password.',
      };
    case 'weak_password':
      return { code: 'invalid_input', message: 'That password is too weak.' };
    case 'same_password':
      return { code: 'invalid_input', message: 'Choose a password you have not used before.' };
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
    case 'over_sms_send_rate_limit':
      return { code: 'rate_limited', message: 'Too many attempts. Wait a few minutes and try again.' };
    case 'signup_disabled':
      return { code: 'registration_closed', message: 'Registration is closed.' };
    case 'provider_disabled':
    case 'provider_not_enabled':
    case 'oauth_provider_not_supported':
      return {
        code: 'provider_not_configured',
        message: 'Google sign-in is not configured for this project yet.',
      };
    case 'session_not_found':
    case 'refresh_token_not_found':
      return {
        code: 'unauthenticated',
        message: 'Your session has ended. Sign in again.',
      };
    case 'validation_failed':
      return { code: 'invalid_input', message: 'Check the form values and try again.' };
    default:
      break;
  }

  if (error.status === 400 && /password/i.test(message)) {
    return invalidCredentials;
  }
  if (error.status === 400) {
    return { code: 'invalid_input', message: 'Check the form values and try again.' };
  }
  if (error.status === 429) {
    return { code: 'rate_limited', message: 'Too many attempts. Wait a few minutes and try again.' };
  }
  return generic;
}
