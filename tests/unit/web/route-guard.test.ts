import { describe, expect, it } from 'vitest';
import { decideRouteAccess, isGuestOnlyPath, isProtectedPath } from '@/lib/route-guard';

describe('protected route guard', () => {
  it('knows which pages need a session', () => {
    expect(isProtectedPath('/dashboard')).toBe(true);
    expect(isProtectedPath('/settings')).toBe(true);
    expect(isProtectedPath('/dashboard/syllabus')).toBe(true);
    expect(isProtectedPath('/login')).toBe(false);
    expect(isProtectedPath('/')).toBe(false);
  });

  it('allows a signed-out visitor to open the dashboard (temporary public access)', () => {
    expect(decideRouteAccess({ pathname: '/dashboard', isAuthenticated: false })).toEqual({
      type: 'allow',
    });
  });

  it('still sends a signed-out visitor from the dashboard to the sign-in page when the gate is on', () => {
    expect(
      decideRouteAccess({ pathname: '/dashboard', isAuthenticated: false, dashboardAuthDisabled: false }),
    ).toEqual({
      type: 'redirect',
      to: '/login?next=%2Fdashboard',
      reason: 'not_signed_in',
    });
  });

  it('sends a signed-in user away from the sign-in page', () => {
    expect(decideRouteAccess({ pathname: '/login', isAuthenticated: true })).toEqual({
      type: 'redirect',
      to: '/dashboard',
      reason: 'already_signed_in',
    });
  });

  it('allows a signed-in user into a protected page', () => {
    expect(decideRouteAccess({ pathname: '/settings', isAuthenticated: true })).toEqual({
      type: 'allow',
    });
  });

  it('allows the public pages either way', () => {
    expect(decideRouteAccess({ pathname: '/', isAuthenticated: false })).toEqual({ type: 'allow' });
    expect(decideRouteAccess({ pathname: '/reset-password', isAuthenticated: false })).toEqual({
      type: 'allow',
    });
    expect(decideRouteAccess({ pathname: '/auth/callback', isAuthenticated: false })).toEqual({
      type: 'allow',
    });
  });

  it('never redirects an API request', () => {
    expect(decideRouteAccess({ pathname: '/api/v1/profile', isAuthenticated: false })).toEqual({
      type: 'allow',
    });
  });

  it('treats only the auth pages as guest-only', () => {
    expect(isGuestOnlyPath('/login')).toBe(true);
    expect(isGuestOnlyPath('/signup')).toBe(true);
    expect(isGuestOnlyPath('/reset-password')).toBe(false);
  });
});
