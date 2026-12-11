import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getPublicEnv } from '@services/config/env';
import { decideRouteAccess } from '@/lib/route-guard';

/**
 * Session refresh and page protection.
 *
 * `proxy.ts` replaced `middleware.ts` in Next.js 16. It runs before a route is
 * rendered. Two jobs:
 *   1. Refresh the Supabase session cookie on every request.
 *   2. Send a signed-out user away from a protected page.
 *
 * It refuses to guess: if Supabase is not configured, no redirect happens and
 * the page itself reports the configuration problem.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  let config;
  try {
    config = getPublicEnv();
  } catch {
    return response;
  }

  const supabase = createServerClient(config.supabaseUrl, config.supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Verified claims. Never `getSession()` here: that trusts the cookie.
  const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }));
  const claims = data?.claims as { sub?: string } | undefined;
  const isAuthenticated = Boolean(claims?.sub);

  const decision = decideRouteAccess({
    pathname: request.nextUrl.pathname,
    isAuthenticated,
  });

  if (decision.type === 'redirect') {
    const url = request.nextUrl.clone();
    const queryIndex = decision.to.indexOf('?');
    url.pathname = queryIndex === -1 ? decision.to : decision.to.slice(0, queryIndex);
    url.search = queryIndex === -1 ? '' : decision.to.slice(queryIndex);

    const redirect = NextResponse.redirect(url);
    // Keep the refreshed session cookies on the redirect response.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    for (const header of ['cache-control', 'expires', 'pragma']) {
      const value = response.headers.get(header);
      if (value) redirect.headers.set(header, value);
    }
    return redirect;
  }

  return response;
}

export const config = {
  matcher: [
    // Run on pages and API routes, skip static assets and images.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
