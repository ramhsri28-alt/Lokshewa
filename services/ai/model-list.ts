export interface AiModelOption {
  id: string;
  name: string;
}

interface RawModel {
  id?: unknown;
  name?: unknown;
  display_name?: unknown;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

/** Parse an OpenAI-compatible /models response into a clean list. */
export function parseModelList(payload: unknown): AiModelOption[] {
  const list: RawModel[] = [];
  if (Array.isArray(payload)) {
    list.push(...(payload as RawModel[]));
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.data)) list.push(...(obj.data as RawModel[]));
    else if (Array.isArray(obj.models)) list.push(...(obj.models as RawModel[]));
    else if (Array.isArray(obj.items)) list.push(...(obj.items as RawModel[]));
  }
  const result: AiModelOption[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const nameCandidate =
      typeof entry?.name === 'string'
        ? entry.name
        : typeof entry?.display_name === 'string'
          ? entry.display_name
          : id;
    result.push({ id, name: nameCandidate.trim() || id });
  }
  return result;
}

/** Returns true for model ids that are not chat completions models. */
export function isChatModel(id: string): boolean {
  const lower = id.toLowerCase();
  const blocked = [
    'embedding',
    'embed',
    'whisper',
    'tts',
    'audio',
    'live',
    'image',
    'moderation',
    'guard',
  ];
  return !blocked.some((token) => lower.includes(token));
}

/** Pick a sensible default model id from an available list. */
export function pickAutoModel(available: AiModelOption[]): string | null {
  const chat = available.filter((model) => isChatModel(model.id));
  if (chat.length === 0) return available[0]?.id ?? null;
  const score = (id: string): number => {
    const lower = id.toLowerCase();
    if (lower.includes('flash')) return 0;
    if (lower.includes('gpt-oss-120')) return 1;
    if (lower.includes('gpt-oss-20')) return 2;
    if (lower.includes('versatile')) return 3;
    if (lower.includes('instant')) return 4;
    if (lower.includes('neon') || lower.includes('carbon') || lower.includes('hydrogen')) return 5;
    return 10;
  };
  const sorted = [...chat].sort((a, b) => {
    const diff = score(a.id) - score(b.id);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
  return sorted[0]?.id ?? null;
}

export interface FetchModelsResult {
  models: AiModelOption[];
  error?: string;
}

/**
 * Fetch the model list from an OpenAI-compatible endpoint.
 * Returns models sorted as returned. Never throws; returns an error string on failure.
 * The key is never included in the returned object or any message.
 */
export async function fetchOpenAiModels(options: {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}): Promise<FetchModelsResult> {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const apiKey = options.apiKey.trim();
  if (!baseUrl) return { models: [], error: 'Server address is missing.' };
  if (!apiKey) return { models: [], error: 'Enter an API key first.' };

  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetchImpl(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return { models: [], error: `Could not load models (HTTP ${response.status}). Check the key and try again.` };
    }
    const payload = await response.json().catch(() => null);
    const models = parseModelList(payload);
    if (models.length === 0) {
      return { models: [], error: 'No models were returned. Check the key and try again.' };
    }
    return { models };
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'Loading models timed out. Try again.'
        : 'Could not reach the provider. Check the key and try again.';
    return { models: [], error: message };
  } finally {
    clearTimeout(timer);
  }
}
