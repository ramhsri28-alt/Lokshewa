import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Shared AI request limit.
 *
 * One small interface, two stores:
 *
 * - `createMemoryRateLimitStore()` counts in one process. Correct for tests and
 *   for a single long-running server. NOT a shared limit on a serverless host.
 * - `createSupabaseRateLimitStore()` counts in the project database with one
 *   atomic statement, so every instance that shares the database shares the
 *   count. It runs as the signed-in user through `consume_ai_rate_limit()` and
 *   holds no service-role key.
 *
 * A store never returns "allowed" when it cannot reach its counter. It throws
 * `RateLimitStoreError`, and the router turns that into a refusal.
 */

export interface RateLimitDecision {
  allowed: boolean;
  /** Requests left in the current window. */
  remaining: number;
  /** When the window ends, as a millisecond timestamp. */
  resetAt: number;
}

export interface RateLimitStore {
  /** Which store this is. Reported by the status API, never a secret. */
  readonly kind?: 'memory' | 'supabase' | 'custom';
  /** True only when the count is shared between server instances. */
  readonly shared?: boolean;
  consume(
    key: string,
    options: { limit: number; windowMs: number },
  ): RateLimitDecision | Promise<RateLimitDecision>;
}

/** A store that answers at once, so a caller can read the decision directly. */
export interface SynchronousRateLimitStore extends RateLimitStore {
  consume(
    key: string,
    options: { limit: number; windowMs: number },
  ): RateLimitDecision;
}

/** A store failure. The request is refused, never allowed. */
export class RateLimitStoreError extends Error {
  readonly code = 'rate_limit_unavailable' as const;

  constructor(message: string) {
    super(message);
    this.name = 'RateLimitStoreError';
  }
}

/** A small fixed-window limiter. Per process, best effort, never a security control. */
export function createMemoryRateLimitStore(
  options: { now?: () => number } = {},
): SynchronousRateLimitStore {
  const hits = new Map<string, number[]>();
  const now = options.now ?? (() => Date.now());

  return {
    kind: 'memory',
    shared: false,
    consume(key, { limit, windowMs }) {
      const at = now();
      const recent = (hits.get(key) ?? []).filter((time) => at - time < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { allowed: false, remaining: 0, resetAt: (recent[0] ?? at) + windowMs };
      }
      recent.push(at);
      hits.set(key, recent);
      return { allowed: true, remaining: Math.max(0, limit - recent.length), resetAt: at + windowMs };
    },
  };
}

/** Boolean wrapper kept for callers that only need the decision. */
export function createUserRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): (key: string) => boolean {
  const store = createMemoryRateLimitStore({ now: options.now });
  return (key: string) =>
    store.consume(key, { limit: options.limit, windowMs: options.windowMs }).allowed;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SupabaseRateLimitStoreOptions {
  /**
   * Called per request. The web layer supplies a client bound to the request
   * cookies, so the counter runs as the signed-in user and row level security
   * applies as usual.
   */
  getClient: () => Promise<SupabaseClient> | SupabaseClient;
  /** Defaults to the migration's function name. */
  functionName?: string;
}

interface ConsumeRow {
  allowed?: unknown;
  remaining?: unknown;
  reset_at?: unknown;
}

/**
 * Database-backed store.
 *
 * `consume_ai_rate_limit` increments and checks in one statement, so a race
 * between two requests cannot let both through on the last slot. The database
 * keys the row on `auth.uid()` and refuses a different id.
 */
export function createSupabaseRateLimitStore(
  options: SupabaseRateLimitStoreOptions,
): RateLimitStore {
  const functionName = options.functionName ?? 'consume_ai_rate_limit';

  return {
    kind: 'supabase',
    shared: true,

    async consume(key, { limit, windowMs }) {
      if (!UUID_PATTERN.test(key)) {
        throw new RateLimitStoreError('A rate limit needs a real user id.');
      }
      if (!Number.isInteger(limit) || limit < 1) {
        throw new RateLimitStoreError('A rate limit needs a positive request count.');
      }
      const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

      let client: SupabaseClient;
      try {
        client = await options.getClient();
      } catch {
        throw new RateLimitStoreError('The shared rate limit could not be reached.');
      }

      const { data, error } = await client.rpc(functionName, {
        p_user_id: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      if (error) {
        throw new RateLimitStoreError('The shared rate limit could not be checked.');
      }

      const row = (Array.isArray(data) ? data[0] : data) as ConsumeRow | null | undefined;
      if (!row || typeof row.allowed !== 'boolean') {
        throw new RateLimitStoreError('The shared rate limit returned no decision.');
      }
      const resetAt = typeof row.reset_at === 'string' ? Date.parse(row.reset_at) : Number.NaN;
      if (!Number.isFinite(resetAt)) {
        throw new RateLimitStoreError('The shared rate limit returned no window end.');
      }

      return {
        allowed: row.allowed,
        remaining: typeof row.remaining === 'number' ? row.remaining : 0,
        resetAt,
      };
    },
  };
}
