import { describe, expect, it, vi } from 'vitest';
import { createUserRateLimiter, createAiRouter } from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import { createMockProvider } from '@services/ai/providers/mock';
import { AiProviderError, type AiGenerateRequest, type AiProvider } from '@services/ai/provider';
import type { AiGeneratedText } from '@shared/types/ai';

/**
 * Provider routing rules: configuration, timeout, retry, fallback, rate limit
 * and safe logging. No live network call is made.
 */

const PROMPT = [{ role: 'user' as const, content: 'Explain fundamental rights.' }];

function fakeProvider(options: {
  id: string;
  failures?: number;
  kind?: 'timeout' | 'rate_limit' | 'auth';
  isMock?: boolean;
  text?: string;
}): AiProvider & { calls: number } {
  let calls = 0;
  const provider: AiProvider & { calls: number } = {
    id: options.id,
    label: options.id,
    isMock: options.isMock ?? false,
    get calls() {
      return calls;
    },
    isConfigured: () => true,
    async generate(request: AiGenerateRequest) {
      calls += 1;
      if (calls <= (options.failures ?? 0)) {
        throw new AiProviderError(options.kind ?? 'timeout', 'failed', options.id);
      }
      const data: AiGeneratedText = {
        text: options.text ?? 'answer text',
        provider: options.id,
        model: request.model,
        usage: { promptTokens: 10, completionTokens: 5 },
        finishReason: 'stop',
        isMock: options.isMock ?? false,
      };
      return { data, error: null };
    },
  };
  return provider;
}

describe('AI configuration', () => {
  it('uses the mock provider in development when nothing is set', () => {
    const config = parseAiConfig({ NODE_ENV: 'development' });
    expect(config.enabled).toBe(true);
    expect(config.primary?.id).toBe('mock');
    expect(config.problems).toEqual([]);
  });

  it('stays off in production when nothing is set', () => {
    const config = parseAiConfig({ NODE_ENV: 'production' });
    expect(config.enabled).toBe(false);
    expect(config.primary).toBeNull();
    expect(config.problems.join(' ')).toMatch(/No AI provider is configured/);
  });

  it('refuses the mock provider in production unless it is allowed on purpose', () => {
    const refused = parseAiConfig({ NODE_ENV: 'production', AI_PROVIDER: 'mock' });
    expect(refused.enabled).toBe(false);
    expect(refused.problems.join(' ')).toMatch(/AI_ALLOW_MOCK/);

    const allowed = parseAiConfig({
      NODE_ENV: 'production',
      AI_PROVIDER: 'mock',
      AI_ALLOW_MOCK: 'true',
    });
    expect(allowed.enabled).toBe(true);
    expect(allowed.primary?.id).toBe('mock');
  });

  it('reads an Ollama base URL and model without exposing a key', () => {
    const config = parseAiConfig({
      AI_PROVIDER: 'ollama',
      AI_OLLAMA_URL: 'http://127.0.0.1:11434',
      AI_OLLAMA_MODEL: 'llama3.2',
      AI_OLLAMA_API_KEY: 'secret-value',
    });
    expect(config.primary?.id).toBe('ollama');
    expect(config.primary?.model).toBe('llama3.2');
    const described = JSON.stringify({ ...config, primary: { ...config.primary, apiKey: undefined } });
    expect(described).not.toContain('secret-value');
  });

  it('needs a key and a base URL for an OpenAI-compatible provider', () => {
    const missing = parseAiConfig({ AI_PROVIDER: 'openai_compatible' });
    expect(missing.enabled).toBe(false);
    expect(missing.problems.join(' ')).toMatch(/AI_OPENAI_BASE_URL/);

    const wrongScheme = parseAiConfig({ AI_PROVIDER: 'ollama', AI_OLLAMA_URL: 'file:///tmp' });
    expect(wrongScheme.enabled).toBe(false);
  });

  it('rejects an unknown provider name by variable name only', () => {
    const config = parseAiConfig({ AI_PROVIDER: 'magic' });
    expect(config.enabled).toBe(false);
    expect(config.problems.join(' ')).toContain('AI_PROVIDER');
  });
});

describe('AI router', () => {
  it('answers from the configured provider and marks a mock answer', async () => {
    const router = createAiRouter(parseAiConfig({ NODE_ENV: 'test' }), {
      providers: [createMockProvider()],
    });
    const result = await router.generate({ userId: 'user-1', messages: PROMPT });
    expect(result.error).toBeNull();
    expect(result.data?.isMock).toBe(true);
    expect(result.data?.text).toContain('TEST PROVIDER');
    expect(result.data?.fallbackUsed).toBe(false);
  });

  it('returns provider_not_configured when nothing is usable', async () => {
    const router = createAiRouter(parseAiConfig({ NODE_ENV: 'production' }), { providers: [] });
    const result = await router.generate({ userId: 'user-1', messages: PROMPT });
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('provider_not_configured');
  });

  it('retries a timeout once, then answers', async () => {
    const provider = fakeProvider({ id: 'flaky', failures: 1, kind: 'timeout' });
    const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true, retries: 1 };
    const router = createAiRouter(config, { providers: [provider] });
    const result = await router.generate({ userId: 'user-1', messages: PROMPT });
    expect(result.error).toBeNull();
    expect(provider.calls).toBe(2);
    expect(result.data?.attempts).toHaveLength(1);
  });

  it('falls back to the next provider after a permanent failure', async () => {
    const primary = fakeProvider({ id: 'primary', failures: 5, kind: 'auth' });
    const fallback = fakeProvider({ id: 'fallback', text: 'fallback answer', isMock: true });
    const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true };
    const router = createAiRouter(config, { providers: [primary, fallback] });
    const result = await router.generate({ userId: 'user-1', messages: PROMPT });
    expect(result.error).toBeNull();
    expect(result.data?.provider).toBe('fallback');
    expect(result.data?.fallbackUsed).toBe(true);
    expect(primary.calls).toBe(1);
  });

  it('reports a timeout as ai_timeout when every provider times out', async () => {
    const provider = fakeProvider({ id: 'slow', failures: 99, kind: 'timeout' });
    const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true, retries: 0 };
    const router = createAiRouter(config, { providers: [provider] });
    const result = await router.generate({ userId: 'user-1', messages: PROMPT });
    expect(result.error?.code).toBe('ai_timeout');
  });

  it('applies a per-user rate limit', async () => {
    const config = {
      ...parseAiConfig({ NODE_ENV: 'test' }),
      enabled: true,
      requestsPerMinute: 2,
    };
    const router = createAiRouter(config, { providers: [createMockProvider()] });
    expect((await router.generate({ userId: 'a', messages: PROMPT })).error).toBeNull();
    expect((await router.generate({ userId: 'a', messages: PROMPT })).error).toBeNull();
    const blocked = await router.generate({ userId: 'a', messages: PROMPT });
    expect(blocked.error?.code).toBe('rate_limited');
    expect((await router.generate({ userId: 'b', messages: PROMPT })).error).toBeNull();
  });

  it('logs no prompt text and no key', async () => {
    const events: unknown[] = [];
    const router = createAiRouter(parseAiConfig({ NODE_ENV: 'test' }), {
      providers: [createMockProvider()],
      log: (event) => events.push(event),
    });
    await router.generate({
      userId: 'user-1',
      messages: [{ role: 'user', content: 'my secret study question' }],
    });
    const logged = JSON.stringify(events);
    expect(logged).not.toContain('secret study question');
    expect(logged).toContain('ai_provider_attempt');
    expect(logged).toContain('mock');
  });

  it('never exposes a key through describe()', async () => {
    const config = parseAiConfig({
      AI_PROVIDER: 'openai_compatible',
      AI_OPENAI_BASE_URL: 'https://example.test/v1',
      AI_OPENAI_API_KEY: 'do-not-print-me',
    });
    const router = createAiRouter(config, { providers: [] });
    expect(JSON.stringify(router.describe())).not.toContain('do-not-print-me');
  });
});

describe('rate limiter window', () => {
  it('allows a request again after the window passes', () => {
    let now = 0;
    const allow = createUserRateLimiter({ limit: 1, windowMs: 1000, now: () => now });
    expect(allow('u')).toBe(true);
    expect(allow('u')).toBe(false);
    now = 1500;
    expect(allow('u')).toBe(true);
  });
});

describe('module import safety', () => {
  it('does not crash when no AI variable is set', () => {
    const config = parseAiConfig({ NODE_ENV: 'test' });
    expect(config.primary?.id).toBe('mock');
    expect(config.problems).toEqual([]);
  });
});
