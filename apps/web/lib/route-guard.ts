import { GUEST_ONLY_ROUTES, PROTECTED_ROUTES, ROUTES } from '@shared/constants/app';

export type RouteDecision =
  | { type: 'allow' }
  | { type: 'redirect'; to: string; reason: 'not_signed_in' | 'already_signed_in' };

function matches(routeList: readonly string[], pathname: string): boolean {
  return routeList.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

export function isProtectedPath(pathname: string): boolean {
  return matches(PROTECTED_ROUTES, pathname);
}

export function isGuestOnlyPath(pathname: string): boolean {
  return matches(GUEST_ONLY_ROUTES, pathname);
}

/**
 * Decide what the proxy does with a request path.
 * Pure function: no cookies, no network, easy to test.
 */
export function decideRouteAccess(input: {
  pathname: string;
  isAuthenticated: boolean;
}): RouteDecision {
  const { pathname, isAuthenticated } = input;

  // API routes check the session themselves and answer with JSON, not a redirect.
  if (pathname.startsWith('/api/')) return { type: 'allow' };

  if (isProtectedPath(pathname) && !isAuthenticated) {
    const next = encodeURIComponent(pathname);
    return { type: 'redirect', to: `${ROUTES.login}?next=${next}`, reason: 'not_signed_in' };
  }

  if (isGuestOnlyPath(pathname) && isAuthenticated) {
    return { type: 'redirect', to: ROUTES.dashboard, reason: 'already_signed_in' };
  }

  return { type: 'allow' };
}
