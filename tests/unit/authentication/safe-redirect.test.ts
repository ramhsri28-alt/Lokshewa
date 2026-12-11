import { describe, expect, it } from 'vitest';
import { safeRedirectPath } from '@services/authentication/safe-redirect';

describe('safe redirect target', () => {
  it('keeps a same-site path', () => {
    expect(safeRedirectPath('/settings')).toBe('/settings');
    expect(safeRedirectPath('/dashboard?tab=notes')).toBe('/dashboard?tab=notes');
  });

  it('falls back for an absolute URL', () => {
    expect(safeRedirectPath('https://evil.example')).toBe('/dashboard');
  });

  it('falls back for a protocol-relative path', () => {
    expect(safeRedirectPath('//evil.example')).toBe('/dashboard');
  });

  it('falls back for a backslash trick', () => {
    expect(safeRedirectPath('/\\evil.example')).toBe('/dashboard');
  });

  it('falls back for a scheme in the path', () => {
    expect(safeRedirectPath('/javascript:alert(1)')).toBe('/dashboard');
  });

  it('falls back for control characters', () => {
    expect(safeRedirectPath('/dash\u0000board')).toBe('/dashboard');
  });

  it('falls back for empty or missing values', () => {
    expect(safeRedirectPath(undefined)).toBe('/dashboard');
    expect(safeRedirectPath('')).toBe('/dashboard');
    expect(safeRedirectPath('   ')).toBe('/dashboard');
  });

  it('uses a custom fallback', () => {
    expect(safeRedirectPath('http://evil.example', '/login')).toBe('/login');
  });
});
