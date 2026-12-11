import { z } from 'zod';
import { DEFAULT_LANGUAGE, DEFAULT_TIMEZONE, LANGUAGES } from '../constants/app';

export const languageSchema = z.enum(
  LANGUAGES.map((language) => language.value) as ['ne', 'en'],
  { message: 'Choose Nepali or English.' },
);

/**
 * Validate an IANA time zone name.
 * `Intl` is available in Node.js, the browser and the edge runtime.
 */
export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1, 'Enter a time zone.')
  .max(64, 'This time zone name is too long.')
  .refine(isValidTimeZone, 'Use an IANA time zone name, for example Asia/Kathmandu.');

export const preferencesUpdateSchema = z.object({
  preferredLanguage: languageSchema.default(DEFAULT_LANGUAGE),
  timezone: timezoneSchema.default(DEFAULT_TIMEZONE),
});

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().max(80, 'Use at most 80 characters.'),
});

export const settingsUpdateSchema = z.object({
  displayName: z.string().trim().max(80, 'Use at most 80 characters.'),
  preferredLanguage: languageSchema,
  timezone: timezoneSchema,
});

export type PreferencesUpdateInput = z.infer<typeof preferencesUpdateSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;
