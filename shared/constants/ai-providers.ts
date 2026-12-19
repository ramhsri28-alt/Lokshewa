/** Owner AI provider presets. Both endpoints are OpenAI-compatible. */

export interface AiProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  /** A sensible default model when Auto is chosen and the live list cannot be read. */
  fallbackModel: string;
}

export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  {
    id: 'gemini',
    label: 'Google AI Studio (Gemini)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    fallbackModel: 'gemini-2.0-flash',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    fallbackModel: 'openai/gpt-oss-120b',
  },
] as const;

export const AI_PROVIDER_AUTO_MODEL = 'auto';

export function aiProviderPresetById(id: string): AiProviderPreset | undefined {
  return AI_PROVIDER_PRESETS.find((preset) => preset.id === id);
}

export function aiProviderPresetByBaseUrl(baseUrl: string): AiProviderPreset | undefined {
  const normalised = baseUrl.trim().replace(/\/+$/, '').toLowerCase();
  return AI_PROVIDER_PRESETS.find(
    (preset) => preset.baseUrl.replace(/\/+$/, '').toLowerCase() === normalised,
  );
}

export function aiProviderIdFromBaseUrl(baseUrl: string): string {
  return aiProviderPresetByBaseUrl(baseUrl)?.id ?? AI_PROVIDER_PRESETS[0]!.id;
}