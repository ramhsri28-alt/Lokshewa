import { z } from 'zod';

export const AI_BASE_URL_MAX = 500;
export const AI_MODEL_MAX = 200;
export const AI_KEY_MIN = 10;
export const AI_KEY_MAX = 500;

export const aiOwnerSettingsSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .min(1, 'Enter the server address.')
    .max(AI_BASE_URL_MAX, 'This address is too long.')
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.username === '' && url.password === '';
      } catch {
        return false;
      }
    }, 'Enter a valid https:// address.'),
  model: z
    .string()
    .trim()
    .min(1, 'Enter the model name.')
    .max(AI_MODEL_MAX, 'This model name is too long.'),
  apiKey: z
    .string()
    .trim()
    .min(AI_KEY_MIN, 'This key looks too short.')
    .max(AI_KEY_MAX, 'This key is too long.'),
});

export type AiOwnerSettingsInput = z.infer<typeof aiOwnerSettingsSchema>;
