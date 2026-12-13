import { AI_LIMITS } from '../../shared/constants/ai';

/**
 * Central AI configuration.
 *
 * - Every value comes from a server environment variable.
 * - No key is ever included in a returned object or a message.
 * - `problems` explains a bad setting by variable name only.
 * - The mock provider is never enabled in production unless it is allowed on
 *   purpose with `AI_ALLOW_MOCK=true`.
 */

export type AiProviderId = 'mock' | 'ollama' | 'openai_compatible';

export interface AiProviderSettings {
  id: AiProviderId;
  label: string;
  model: string;
  baseUrl: string | null;
  /** Present only in server memory. Never serialised to a client. */
  apiKey: string | null;
}

export interface AiConfig {
  enabled: boolean;
  primary: AiProviderSettings | null;
  fallbacks: AiProviderSettings[];
  timeoutMs: number;
  maxOutputTokens: number;
  contextMaxChars: number;
  retries: number;
  requestsPerMinute: number;
  /** Which request-limit store the app uses. Names only, never a value. */
  rateLimitStoreKind: 'memory' | 'supabase';
  isProduction: boolean;
  allowMock: boolean;
  problems: string[];
}

export type AiEnvSource = Record<string, string | undefined>;

function readPositiveInt(value: string | undefined, fallback: number, max: number): number {
  const parsed = Number.parseInt((value ?? '').trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

function readId(value: string): AiProviderId | null {
  const normalised = value.trim().toLowerCase().replace(/[- ]/g, '_');
  if (normalised === 'mock' || normalised === 'none') return 'mock';
  if (normalised === 'ollama') return 'ollama';
  if (normalised === 'openai_compatible' || normalised === 'openai') return 'openai_compatible';
  return null;
}

function providerFromEnv(
  id: AiProviderId,
  source: AiEnvSource,
  problems: string[],
): AiProviderSettings | null {
  if (id === 'mock') {
    return { id: 'mock', label: 'Local test provider', model: 'mock-1', baseUrl: null, apiKey: null };
  }

  if (id === 'ollama') {
    const baseUrl = (source.AI_OLLAMA_URL ?? 'http://127.0.0.1:11434').trim();
    if (!/^https?:\/\//i.test(baseUrl)) {
      problems.push('AI_OLLAMA_URL must start with http:// or https://.');
      return null;
    }
    return {
      id: 'ollama',
      label: 'Ollama (self-hosted)',
      model: (source.AI_OLLAMA_MODEL ?? source.AI_MODEL ?? 'llama3.2').trim(),
      baseUrl: baseUrl.replace(/\/+$/, ''),
      apiKey: (source.AI_OLLAMA_API_KEY ?? '').trim() || null,
    };
  }

  const baseUrl = (source.AI_OPENAI_BASE_URL ?? '').trim();
  const apiKey = (source.AI_OPENAI_API_KEY ?? '').trim();
  if (!baseUrl) {
    problems.push('AI_OPENAI_BASE_URL is required for the openai_compatible provider.');
    return null;
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    problems.push('AI_OPENAI_BASE_URL must start with http:// or https://.');
    return null;
  }
  if (!apiKey) {
    problems.push('AI_OPENAI_API_KEY is required for the openai_compatible provider.');
    return null;
  }
  return {
    id: 'openai_compatible',
    label: 'OpenAI-compatible server',
    model: (source.AI_OPENAI_MODEL ?? source.AI_MODEL ?? 'default').trim(),
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
  };
}

/**
 * Build the configuration. With nothing set, a development process gets the
 * mock provider so the pipeline can be tested; production stays disabled.
 */
export function parseAiConfig(source: AiEnvSource = process.env): AiConfig {
  const problems: string[] = [];
  const isProduction = (source.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  const allowMock = (source.AI_ALLOW_MOCK ?? '').trim().toLowerCase() === 'true';
  const requested = (source.AI_PROVIDER ?? '').trim();

  const base: AiConfig = {
    enabled: false,
    primary: null,
    fallbacks: [],
    timeoutMs: readPositiveInt(source.AI_TIMEOUT_MS, AI_LIMITS.providerTimeoutMs, 120_000),
    maxOutputTokens: readPositiveInt(source.AI_MAX_OUTPUT_TOKENS, AI_LIMITS.maxOutputTokens, 4000),
    contextMaxChars: readPositiveInt(source.AI_CONTEXT_MAX_CHARS, AI_LIMITS.contextMaxChars, 32000),
    retries: readPositiveInt(source.AI_REQUEST_RETRIES, AI_LIMITS.providerRetries, 3),
    requestsPerMinute: readPositiveInt(
      source.AI_REQUESTS_PER_MINUTE,
      AI_LIMITS.requestsPerMinute,
      120,
    ),
    // Default: shared database store. Tests force the memory store with
    // AI_RATE_LIMIT_STORE=memory. The status API reports the active mode.
    rateLimitStoreKind:
      (source.AI_RATE_LIMIT_STORE ?? 'supabase').trim().toLowerCase() === 'memory'
        ? 'memory'
        : 'supabase',
    isProduction,
    allowMock,
    problems,
  };

  const wantedIds: AiProviderId[] = [];
  if (requested === '') {
    if (!isProduction) wantedIds.push('mock');
    else problems.push('No AI provider is configured.');
  } else {
    const primary = readId(requested);
    if (!primary) {
      problems.push('AI_PROVIDER must be one of: none, mock, ollama, openai_compatible.');
    } else if (requested.trim().toLowerCase() === 'none') {
      // Explicitly off.
    } else {
      wantedIds.push(primary);
      for (const entry of (source.AI_PROVIDER_FALLBACKS ?? '').split(',')) {
        if (!entry.trim()) continue;
        const fallback = readId(entry);
        if (!fallback) {
          problems.push('AI_PROVIDER_FALLBACKS holds an unknown provider name.');
          continue;
        }
        if (!wantedIds.includes(fallback)) wantedIds.push(fallback);
      }
    }
  }

  const mockBlocked = wantedIds.includes('mock') && isProduction && !allowMock;
  if (mockBlocked) {
    problems.push(
      'The mock AI provider is refused in production. Set AI_ALLOW_MOCK=true only for a local test, or configure a real provider.',
    );
  }

  const settings = wantedIds
    .filter((id) => !(id === 'mock' && mockBlocked))
    .map((id) => providerFromEnv(id, source, problems))
    .filter((value): value is AiProviderSettings => value !== null);

  const [primary, ...fallbacks] = settings;
  return {
    ...base,
    enabled: settings.length > 0,
    primary: primary ?? null,
    fallbacks,
  };
}

/** A safe description for a status page. It holds no key and no base URL secret. */
export function describeAiConfig(config: AiConfig): {
  enabled: boolean;
  provider: string | null;
  model: string | null;
  fallbacks: string[];
  isMock: boolean;
  timeoutMs: number;
  requestsPerMinute: number;
  rateLimitStoreKind: 'memory' | 'supabase';
  rateLimitShared: boolean;
  problems: string[];
  message: string;
} {
  const isMock = config.primary?.id === 'mock';
  return {
    enabled: config.enabled,
    provider: config.primary?.id ?? null,
    model: config.primary?.model ?? null,
    fallbacks: config.fallbacks.map((provider) => provider.id),
    isMock,
    timeoutMs: config.timeoutMs,
    requestsPerMinute: config.requestsPerMinute,
    rateLimitStoreKind: config.rateLimitStoreKind,
    rateLimitShared: config.rateLimitStoreKind === 'supabase',
    problems: [...config.problems],
    message: !config.enabled
      ? 'No AI provider is configured. The study companion is off. Nothing is simulated.'
      : isMock
        ? 'A local test provider is active. Its answers are fixed samples, not real AI output.'
        : `AI responses come from ${config.primary?.label ?? config.primary?.id}. Answers still need checking against your sources.`,
  };
}
