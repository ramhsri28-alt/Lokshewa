/** The stable response shapes used by every API route and server action. */

export type ApiErrorCode =
  | 'invalid_input'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'registration_closed'
  | 'examination_not_ready'
  | 'conflict'
  | 'unsupported_format'
  | 'file_too_large'
  | 'quota_exceeded'
  | 'processing_failed'
  | 'storage_unavailable'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'provider_not_configured'
  | 'provider_unavailable'
  | 'ai_timeout'
  | 'rate_limited'
  | 'config_error'
  | 'server_error';


export interface ApiError {
  code: ApiErrorCode;
  /** Safe for the browser. Never carries a secret or a vendor payload. */
  message: string;
  details?: Record<string, string[]>;
}

export type ApiResult<T> = { data: T; error: null } | { data: null; error: ApiError };

export interface ApiErrorBody {
  error: ApiError;
}
