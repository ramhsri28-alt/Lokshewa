import { NextResponse } from 'next/server';
import type { ApiError, ApiErrorCode } from '@shared/types/api';

/** JSON success response. */
export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ data, error: null }, { status });
}

/** JSON error response with the stable shape from shared/types/api. */
export function jsonError(
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: Record<string, string[]>,
): NextResponse {
  const error: ApiError = details ? { code, message, details } : { code, message };
  return NextResponse.json({ data: null, error }, { status });
}

export function jsonFromApiError(error: ApiError, status = 400): NextResponse {
  return NextResponse.json(
    { data: null, error },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Never cache a response that depends on the session. */
export function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export function statusForError(code: ApiErrorCode): number {
  switch (code) {
    case 'invalid_input':
      return 400;
    case 'unauthenticated':
      return 401;
    case 'forbidden':
      return 403;
    case 'not_found':
      return 404;
    case 'registration_closed':
      return 403;
    case 'rate_limited':
      return 429;
    case 'unsupported_format':
      return 415;
    case 'file_too_large':
      return 413;
    case 'quota_exceeded':
      return 413;
    case 'processing_failed':
      return 422;
    case 'storage_unavailable':
      return 503;
    case 'examination_not_ready':
      return 409;
    case 'conflict':
      return 409;
    case 'config_error':
      return 503;
    case 'provider_not_configured':
      return 503;
    case 'provider_unavailable':
      return 503;
    case 'ai_timeout':
      return 504;
    default:
      return 500;
  }
}
