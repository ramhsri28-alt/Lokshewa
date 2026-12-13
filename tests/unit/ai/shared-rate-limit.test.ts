import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createSupabaseRateLimitStore,
  RateLimitStoreError,
} from '@services/ai/rate-limit';
import {
  createAiRouter,
  createMemoryRateLimitStore,
  createRequestAiRouter,
} from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import { createMockProvider } from '@services/ai/providers/mock';

/**
 * Stage 5.2 shared rate limit.
 *
 * These tests use fakes only. They prove the TypeScript behaviour: identity,
 * refusal on error, and the router mapping. The atomicity of the SQL function
 * is proved separately on a local PostgreSQL engine (see
 * scripts/validate-rate-limits-postgres.mjs). Nothing here calls a real
 * Supabase project or a real AI provider.
 */

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const PROMPT = [{ role: 'user' as const, content: 'Explain fundamental rights.' }];

interface FakeDecision {
  allowed: boolean;
  remaining: number;
  reset_at: string;
}

/** A fake Supabase client whose `rpc` runs the same rule as the SQL function. */
function fakeClient(decide: (userId: string, limit: number) => FakeDecision | { error: unknown }) {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    expect(fn).toBe('consume_ai_rate_limit');
    const userId = String(args.p_user_id ?? '');
    const limit = Number(args.p_limit ?? 0);
    const result = decide(userId, limit);
    if ('error' in result) return { data: null, error: result.error };
    return { data: [result], error: null };
  });
  return { rpc } as unknown as SupabaseClient & { rpc: typeof rpc };
}

function configWith(requestsPerMinute: number) {
  return {
    ...parseAiConfig({ NODE_ENV: 'test', AI_RATE_LIMIT_STORE: 'memory' }),
    enabled: true,
    retries: 0,
    requestsPerMinute,
  };
}

describe('supabase rate-limit store', () => {
  it('shares one count between two store instances', async () => {
    const counts = new Map<string, number>();
    const client = fakeClient((userId, limit) => {
      const next = (counts.get(userId) ?? 0) + 1;
      counts.set(userId, next);
      return {
        allowed: next <= limit,
        remaining: Math.max(0, limit - next),
        reset_at: new Date(Date.now() + 60_000).toISOString(),
      };
    });
    const first = createSupabaseRateLimitStore({ getClient: () => client });
    const second = createSupabaseRateLimitStore({ getClient: () => client });
    const options = { limit: 2, windowMs: 60_000 };

    expect((await first.consume(USER_A, options)).allowed).toBe(true);
    const secondHit = await second.consume(USER_A, options);
    expect(secondHit.allowed).toBe(true);
    expect(secondHit.remaining).toBe(0);
    expect((await first.consume(USER_A, options)).allowed).toBe(false);
  });

  it('keeps two users independent', async () => {
    const counts = new Map<string, number>();
    const client = fakeClient((userId, limit) => {
      const next = (counts.get(userId) ?? 0) + 1;
      counts.set(userId, next);
      return {
        allowed: next <= limit,
        remaining: Math.max(0, limit - next),
        reset_at: new Date(Date.now() + 60_000).toISOString(),
      };
    });
    const store = createSupabaseRateLimitStore({ getClient: () => client });
    const options = { limit: 1, windowMs: 60_000 };
    expect((await store.consume(USER_A, options)).allowed).toBe(true);
    expect((await store.consume(USER_B, options)).allowed).toBe(true);
    expect((await store.consume(USER_B, options)).allowed).toBe(false);
  });

  it('sends the signed-in user id, not a shared key', async () => {
    const seen: string[] = [];
    const client = fakeClient((userId) => {
      seen.push(userId);
      return { allowed: true, remaining: 9, reset_at: new Date(Date.now() + 60_000).toISOString() };
    });
    const store = createSupabaseRateLimitStore({ getClient: () => client });
    await store.consume(USER_A, { limit: 10, windowMs: 60_000 });
    expect(seen).toEqual([USER_A]);
    expect(JSON.stringify(seen)).not.toContain('service_role');
    expect(JSON.stringify(seen)).not.toContain('sb_secret');
  });

  it('rejects a non-user id before any database call', async () => {
    const client = fakeClient(() => ({
      allowed: true,
      remaining: 1,
      reset_at: new Date().toISOString(),
    }));
    const store = createSupabaseRateLimitStore({ getClient: () => client });
    await expect(
      store.consume('not-a-user', { limit: 1, windowMs: 60_000 }),
    ).rejects.toBeInstanceOf(RateLimitStoreError);
    await expect(store.consume('', { limit: 1, windowMs: 60_000 })).rejects.toBeInstanceOf(
      RateLimitStoreError,
    );
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it('refuses, never allows, when the database returns an error', async () => {
    const client = fakeClient(() => ({ error: { message: 'connection lost' } }));
    const store = createSupabaseRateLimitStore({ getClient: () => client });
    await expect(
      store.consume(USER_A, { limit: 1, windowMs: 60_000 }),
    ).rejects.toBeInstanceOf(RateLimitStoreError);
  });

  it('refuses when the client factory fails', async () => {
    const store = createSupabaseRateLimitStore({
      getClient: () => {
        throw new Error('no session');
      },
    });
    await expect(
      store.consume(USER_A, { limit: 1, windowMs: 60_000 }),
    ).rejects.toBeInstanceOf(RateLimitStoreError);
  });

  it('refuses a malformed decision instead of guessing', async () => {
    const client = {
      rpc: vi.fn(async () => ({ data: [{ allowed: 'yes' }], error: null })),
    } as unknown as SupabaseClient;
    const store = createSupabaseRateLimitStore({ getClient: () => client });
    await expect(
      store.consume(USER_A, { limit: 1, windowMs: 60_000 }),
    ).rejects.toBeInstanceOf(RateLimitStoreError);
  });
});

describe('router with the shared store', () => {
  it('maps a store failure to server_error and never calls the provider', async () => {
    let calls = 0;
    const baseProvider = createMockProvider();
    const provider = {
      ...baseProvider,
      async generate(
        request: Parameters<typeof baseProvider.generate>[0],
      ) {
        calls += 1;
        return baseProvider.generate(request);
      },
    };
    const failing = createSupabaseRateLimitStore({
      getClient: () => {
        throw new Error('offline');
      },
    });
    const router = createAiRouter(configWith(5), {
      providers: [provider],
      rateLimitStore: failing,
    });
    const result = await router.generate({ userId: USER_A, messages: PROMPT });
    expect(result.error?.code).toBe('server_error');
    expect(calls).toBe(0);
    expect(JSON.stringify(result)).not.toContain('offline');
  });

  it('keeps the memory store working for tests', async () => {
    const router = createAiRouter(configWith(1), {
      providers: [createMockProvider()],
      rateLimitStore: createMemoryRateLimitStore({ now: () => 0 }),
    });
    expect((await router.generate({ userId: USER_A, messages: PROMPT })).error).toBeNull();
    const blocked = await router.generate({ userId: USER_A, messages: PROMPT });
    expect(blocked.error?.code).toBe('rate_limited');
  });
});

describe('createRequestAiRouter', () => {
  it('uses memory only when AI_RATE_LIMIT_STORE=memory', () => {
    const memoryRouter = createRequestAiRouter({
      getClient: () => {
        throw new Error('must not be called for memory mode');
      },
      source: { NODE_ENV: 'test', AI_PROVIDER: 'mock', AI_RATE_LIMIT_STORE: 'memory' },
    });
    expect(memoryRouter.rateLimitStore.kind).toBe('memory');
    expect(memoryRouter.rateLimitStore.shared).toBe(false);
    expect(memoryRouter.describe().rateLimitStoreKind).toBe('memory');
    expect(memoryRouter.describe().rateLimitShared).toBe(false);

    const sharedRouter = createRequestAiRouter({
      getClient: () => fakeClient(() => ({
        allowed: true,
        remaining: 1,
        reset_at: new Date().toISOString(),
      })),
      source: { NODE_ENV: 'test', AI_PROVIDER: 'mock' },
    });
    expect(sharedRouter.rateLimitStore.kind).toBe('supabase');
    expect(sharedRouter.rateLimitStore.shared).toBe(true);
    expect(sharedRouter.describe().rateLimitStoreKind).toBe('supabase');
    expect(sharedRouter.describe().rateLimitShared).toBe(true);
  });

  it('reports the mode without any key or base URL', () => {
    const router = createRequestAiRouter({
      getClient: () => fakeClient(() => ({
        allowed: true,
        remaining: 1,
        reset_at: new Date().toISOString(),
      })),
      source: {
        NODE_ENV: 'test',
        AI_PROVIDER: 'openai_compatible',
        AI_OPENAI_BASE_URL: 'https://example.test/v1',
        AI_OPENAI_API_KEY: 'do-not-print-me',
        AI_RATE_LIMIT_STORE: 'supabase',
      },
    });
    const described = JSON.stringify(router.describe());
    expect(described).not.toContain('do-not-print-me');
    expect(described).not.toContain('example.test');
    expect(described).toContain('"rateLimitStoreKind":"supabase"');
    expect(described).toContain('"rateLimitShared":true');
  });
});
