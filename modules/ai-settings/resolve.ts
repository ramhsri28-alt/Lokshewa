import type { AiEnvSource } from '../../services/ai/config';
import { createRequestAiRouter, type AiRouter } from '../../services/ai/router';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getAiOwnerSettings,
  type AiOwnerSettings,
} from '../../services/database/ai-settings-repository';

/**
 * Build the env source for one request.
 *
 * Owner-saved Settings win over environment values for the
 * openai-compatible provider. With no saved row, env values are used, so
 * old behaviour is unchanged (mock in development, off in production).
 * Only the owner account can read the saved row (RLS), so only the owner
 * gets a working provider from a saved key. The key never leaves the server.
 */
export function aiEnvSourceWithOwnerSettings(
  env: AiEnvSource,
  saved: AiOwnerSettings | null,
): AiEnvSource {
  if (!saved) return env;
  return {
    ...env,
    AI_PROVIDER: 'openai_compatible',
    AI_OPENAI_BASE_URL: saved.baseUrl,
    AI_OPENAI_API_KEY: saved.apiKey,
    AI_OPENAI_MODEL: saved.model,
  };
}

/** Async form: read the saved row for this user, then build the source. */
export async function resolveAiEnvSource(
  supabase: SupabaseClient,
  userId: string,
  env: AiEnvSource = process.env,
): Promise<{ source: AiEnvSource; saved: AiOwnerSettings | null }> {
  const result = await getAiOwnerSettings(supabase, userId);
  const saved = result.data ?? null;
  return { source: aiEnvSourceWithOwnerSettings(env, saved), saved };
}

/**
 * A request router that uses owner-saved Settings when they exist.
 * Falls back to env-only behaviour when no row exists or the read fails.
 */
export async function createOwnerAwareAiRouter(options: {
  supabase: SupabaseClient;
  userId: string;
  source?: AiEnvSource;
  providers?: AiRouter['providers'];
  fetchImpl?: typeof fetch;
  log?: (event: import('../../services/ai/router').AiLogEvent) => void;
}): Promise<AiRouter> {
  const { source } = await resolveAiEnvSource(options.supabase, options.userId, options.source);
  return createRequestAiRouter({
    getClient: () => options.supabase,
    source,
    providers: options.providers,
    fetchImpl: options.fetchImpl,
    log: options.log,
  });
}
