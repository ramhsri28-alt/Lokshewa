import type { ApiError } from '../../shared/types/api';

/**
 * Map a Supabase/Postgres error to the stable API error shape.
 * A vendor message is never passed to the browser.
 */

export interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string | null;
}

export function mapDatabaseError(error: PostgrestLikeError): ApiError {
  const code = error.code ?? '';

  // 23505 unique_violation
  if (code === '23505') {
    return { code: 'invalid_input', message: 'That record already exists.' };
  }
  // 23503 foreign_key_violation
  if (code === '23503') {
    return { code: 'invalid_input', message: 'A related record is missing.' };
  }
  // 23514 check_violation
  if (code === '23514') {
    return { code: 'invalid_input', message: 'A value is not allowed.' };
  }
  // 42501 insufficient_privilege — a row-level security refusal.
  if (code === '42501') {
    return { code: 'forbidden', message: 'You do not have access to this record.' };
  }
  // PGRST116 no rows returned by `.single()`
  if (code === 'PGRST116') {
    return { code: 'not_found', message: 'That record was not found.' };
  }
  return { code: 'server_error', message: 'The database request failed.' };
}
