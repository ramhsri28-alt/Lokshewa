import { describe, expect, it } from 'vitest';
import {
  createServerSupabaseClientWithCookies,
  toRuntimeConfig,
} from '@services/database/supabase-clients';

describe('Supabase client configuration', () => {
  it('maps public config to runtime config', () => {
    expect(
      toRuntimeConfig({
        supabaseUrl: 'https://example.supabase.co',
        supabasePublishableKey: 'sb_publishable_test',
        appUrl: 'http://localhost:3000',
        googleEnabled: false,
      }),
    ).toEqual({
      url: 'https://example.supabase.co',
      publishableKey: 'sb_publishable_test',
    });
  });

  it('creates a server client bound to the supplied cookies', () => {
    const client = createServerSupabaseClientWithCookies(
      { getAll: () => [], setAll: () => {} },
      { url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test' },
    );
    expect(client.auth).toBeDefined();
    expect(typeof client.auth.getClaims).toBe('function');
    expect(typeof client.from).toBe('function');
  });

  it('builds a client per request, not a shared one', () => {
    const adapter = { getAll: () => [], setAll: () => {} };
    const config = { url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test' };
    const first = createServerSupabaseClientWithCookies(adapter, config);
    const second = createServerSupabaseClientWithCookies(adapter, config);
    expect(first).not.toBe(second);
  });
});
