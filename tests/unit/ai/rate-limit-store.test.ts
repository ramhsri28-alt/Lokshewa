import { describe, expect, it } from 'vitest';
import {
  createAiRouter,
  createMemoryRateLimitStore,
  type RateLimitStore,
} from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import { createMockProvider } from '@services/ai/providers/mock';

/**
 * Rate-limit behaviour.
 *
 * The default store lives in one process. A shared store is an injected
 * interface, so a serverless deployment can supply a shared counter without a
 * change to the router. These tests use fakes only.
 */

const PROMPT = [{ role: 'user' as const, content: 'Explain fundamental rights.' }];

function configWith(requestsPerMinute: number) {
  return {
    ...parseAiConfig({ NODE_ENV: 'test' }),
    enabled: true,
    retries: 0,
    requestsPerMinute,
  };
}

describe('memory rate-limit store', () => {
  it('allows the limit, then refuses, then allows again after the window', async () => {
    let clock = 0;
    const store = createMemoryRateLimitStore({ now: () => clock });
    const options = { limit: 2, windowMs: 1000 };

    expect((await store.consume('user-a', options)).allowed).toBe(true);
    expect((await store.consume('user-a', options)).allowed).toBe(true);
    const refused = await store.consume('user-a', options);
    expect(refused.allowed).toBe(false);
    expect(refused.remaining).toBe(0);

    clock = 1001;
    expect((await store.consume('user-a', options)).allowed).toBe(true);
  });

  it('counts each user separately', async () => {
    const store = createMemoryRateLimitStore({ now: () => 0 });
    const options = { limit: 1, windowMs: 1000 };
    expect((await store.consume('user-a', options)).allowed).toBe(true);
    expect((await store.consume('user-b', options)).allowed).toBe(true);
    expect((await store.consume('user-a', options)).allowed).toBe(false);
  });
});

describe('router with an injected store', () => {
  it('shares one limit across two router instances', async () => {
    const store = createMemoryRateLimitStore({ now: () => 0 });
    const config = configWith(1);
    const first = createAiRouter(config, { providers: [createMockProvider()], rateLimitStore: store });
    const second = createAiRouter(config, {
      providers: [createMockProvider()],
      rateLimitStore: store,
    });

    const ok = await first.generate({ userId: 'user-a', messages: PROMPT });
    expect(ok.error).toBeNull();

    const refused = await second.generate({ userId: 'user-a', messages: PROMPT });
    expect(refused.error?.code).toBe('rate_limited');
  });

  it('awaits an asynchronous shared store', async () => {
    const seen: string[] = [];
    const store: RateLimitStore = {
      async consume(key, options) {
        seen.push(`${key}:${options.limit}`);
        return { allowed: false, remaining: 0, resetAt: 1 };
      },
    };
    const router = createAiRouter(configWith(5), {
      providers: [createMockProvider()],
      rateLimitStore: store,
    });
    const result = await router.generate({ userId: 'user-a', messages: PROMPT });
    expect(result.error?.code).toBe('rate_limited');
    expect(seen).toEqual(['user-a:5']);
  });

  it('does not call the provider when the store refuses', async () => {
    let calls = 0;
    const provider = {
      ...createMockProvider(),
      async generate() {
        calls += 1;
        return createMockProvider().generate({
          model: 'mock-1',
          messages: PROMPT,
          maxOutputTokens: 10,
          timeoutMs: 1000,
        });
      },
    };
    const router = createAiRouter(configWith(1), {
      providers: [provider],
      rateLimitStore: { consume: () => ({ allowed: false, remaining: 0, resetAt: 0 }) },
    });
    await router.generate({ userId: 'user-a', messages: PROMPT });
    expect(calls).toBe(0);
  });
});
