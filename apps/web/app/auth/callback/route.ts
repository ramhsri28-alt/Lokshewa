import { NextResponse } from 'next/server';
import { ConfigError } from '@services/config/env';
import { finishAuthLink } from '@/app/actions/auth';

/**
 * GET /auth/callback
 *
 * Handles two kinds of link:
 * - `?code=...`          OAuth sign-in and PKCE email links.
 * - `?token_hash=...`    email confirm / recovery links that carry a token hash.
 *
 * The result is always a safe same-site redirect. No secret is echoed back.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const params = url.searchParams;

  const providerError = params.get('error');
  if (providerError) {
    // For example `access_denied` when the user closes the Google window.
    return NextResponse.redirect(new URL('/login?auth_error=provider_denied', url.origin));
  }

  let target: string;
  try {
    target = await finishAuthLink({
      code: params.get('code') ?? undefined,
      tokenHash: params.get('token_hash') ?? undefined,
      type: params.get('type') ?? undefined,
      next: params.get('next') ?? undefined,
    });
  } catch (error) {
    if (error instanceof ConfigError) {
      return NextResponse.redirect(new URL('/login?auth_error=config', url.origin));
    }
    return NextResponse.redirect(new URL('/login?auth_error=link_invalid', url.origin));
  }

  return NextResponse.redirect(new URL(target, url.origin));
}
