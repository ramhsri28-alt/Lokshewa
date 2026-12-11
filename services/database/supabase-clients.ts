import { createBrowserClient, createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPublicEnv, type PublicConfig } from '../config/env';

/**
 * Client factories.
 *
 * - `createBrowserSupabaseClient()` runs in the browser and uses the
 *   publishable key only. One instance per tab.
 * - `createServerSupabaseClientWithCookies()` runs on the server. The caller
 *   supplies the cookie adapter, because only the web layer knows about
 *   `next/headers` or a `NextRequest`.
 *
 * No service-role key is used in Stage 1. Nothing here can bypass row-level
 * security.
 */

export interface CookieToSet {
  name: string;
  value: string;
  options?: Record<string, unknown>;
}

export interface CookieAdapter {
  getAll(): { name: string; value: string }[];
  setAll(cookies: CookieToSet[]): void;
}

export interface SupabaseRuntimeConfig {
  url: string;
  publishableKey: string;
}

export function toRuntimeConfig(config: PublicConfig): SupabaseRuntimeConfig {
  return { url: config.supabaseUrl, publishableKey: config.supabasePublishableKey };
}

let browserClient: SupabaseClient | null = null;

/** Browser client. Uses the publishable key from the public environment only. */
export function createBrowserSupabaseClient(): SupabaseClient {
  if (browserClient) return browserClient;
  const { url, publishableKey } = toRuntimeConfig(getPublicEnv());
  browserClient = createBrowserClient(url, publishableKey);
  return browserClient;
}

/** Server client bound to the request cookies. Create one per request. */
export function createServerSupabaseClientWithCookies(
  cookies: CookieAdapter,
  config: SupabaseRuntimeConfig = toRuntimeConfig(getPublicEnv()),
): SupabaseClient {
  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookies.setAll(cookiesToSet as CookieToSet[]);
      },
    },
  });
}
