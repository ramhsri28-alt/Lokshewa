import type { AiEnvSource } from '../../services/ai/config';
import { createRequestAiRouter, type AiRouter } from '../../services/ai/router';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getAiOwnerSettings,
  type AiOwnerSettings,
} from '../../services/database/ai-settings-repository';
import { AI_PROVIDER_AUTO_MODEL } from '../../shared/constants/ai-providers';
import { aiProviderPresetByBaseUrl } from '../../shared/constants/ai-providers';
import { fetchOpenAiModels, pickAutoModel } from '../../services/ai/model-list';

/**
 * Build the env source for one request.
 *
 * Owner-saved Settings win over environment values for the
 * openai-compatible provider. With no saved row, env values are used, so
 * old behaviour is unchanged (mock in development, off in production).
 * Only the owner account can read the saved row (RLS), so only the owner
 * gets a working provider from a saved key. The key never leaves the server.
 *
 * When the saved model is "auto", the caller must resolve it before calling
 * this function (see resolveAiEnvSource). This sync helper passes the value
 * through unchanged.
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
  fetchImpl: typeof fetch = fetch,
): Promise<{ source: AiEnvSource; saved: AiOwnerSettings | null }> {
  const result = await getAiOwnerSettings(supabase, userId);
  const saved = result.data ?? null;
  if (!saved) return { source: env, saved: null };

  let model = saved.model;
  if (model.trim().toLowerCase() === AI_PROVIDER_AUTO_MODEL) {
    const fetched = await fetchOpenAiModels({
      baseUrl: saved.baseUrl,
      apiKey: saved.apiKey,
      fetchImpl,
    });
    const picked = pickAutoModel(fetched.models);
    if (picked) {
      model = picked;
    } else {
      const preset = aiProviderPresetByBaseUrl(saved.baseUrl);
      model = preset?.fallbackModel ?? saved.model;
    }
  }

  const resolved: AiOwnerSettings = { ...saved, model };
  return { source: aiEnvSourceWithOwnerSettings(env, resolved), saved };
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
  const { source } = await resolveAiEnvSource(
    options.supabase,
    options.userId,
    options.source,
    options.fetchImpl,
  );
  return createRequestAiRouter({
    getClient: () => options.supabase,
    source,
    providers: options.providers,
    fetchImpl: options.fetchImpl,
    log: options.log,
  });
}