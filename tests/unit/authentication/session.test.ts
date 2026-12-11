import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSignedInUser } from '@services/authentication/session';

function fakeClient(getClaims: () => Promise<unknown>): SupabaseClient {
  return { auth: { getClaims } } as unknown as SupabaseClient;
}

describe('verified session reader', () => {
  it('returns the user from verified claims', async () => {
    const client = fakeClient(async () => ({
      data: { claims: { sub: 'user-1', email: 'owner@example.com' } },
      error: null,
    }));
    await expect(getSignedInUser(client)).resolves.toEqual({
      id: 'user-1',
      email: 'owner@example.com',
    });
  });

  it('returns null when there are no claims', async () => {
    const client = fakeClient(async () => ({ data: { claims: null }, error: null }));
    await expect(getSignedInUser(client)).resolves.toBeNull();
  });

  it('returns null when verification fails', async () => {
    const client = fakeClient(async () => ({
      data: null,
      error: { code: 'session_not_found', message: 'no session' },
    }));
    await expect(getSignedInUser(client)).resolves.toBeNull();
  });

  it('returns null when the auth call throws', async () => {
    const client = fakeClient(async () => {
      throw new Error('network down');
    });
    await expect(getSignedInUser(client)).resolves.toBeNull();
  });

  it('returns null for claims without a subject', async () => {
    const client = fakeClient(async () => ({ data: { claims: { email: 'x@y.com' } }, error: null }));
    await expect(getSignedInUser(client)).resolves.toBeNull();
  });

  it('does not read the unverified session', async () => {
    const getSession = vi.fn();
    const client = {
      auth: {
        getClaims: async () => ({ data: { claims: { sub: 'user-2' } }, error: null }),
        getSession,
      },
    } as unknown as SupabaseClient;
    await getSignedInUser(client);
    expect(getSession).not.toHaveBeenCalled();
  });
});
