import { describe, expect, it } from 'vitest';
import {
  isValidTimeZone,
  preferencesUpdateSchema,
  settingsUpdateSchema,
} from '@shared/schemas/preferences';

describe('time zone validation', () => {
  it('accepts an IANA name', () => {
    expect(isValidTimeZone('Asia/Kathmandu')).toBe(true);
  });

  it('rejects an unknown name', () => {
    expect(isValidTimeZone('Asia/Katmandu_Nowhere')).toBe(false);
  });

  it('rejects an empty value and a very long value', () => {
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('x'.repeat(100))).toBe(false);
  });
});

describe('preference input', () => {
  it('applies the Nepali and Kathmandu defaults', () => {
    const parsed = preferencesUpdateSchema.parse({});
    expect(parsed.preferredLanguage).toBe('ne');
    expect(parsed.timezone).toBe('Asia/Kathmandu');
  });

  it('accepts English', () => {
    const parsed = preferencesUpdateSchema.parse({
      preferredLanguage: 'en',
      timezone: 'Asia/Kathmandu',
    });
    expect(parsed.preferredLanguage).toBe('en');
  });

  it('rejects an unsupported language', () => {
    expect(
      preferencesUpdateSchema.safeParse({ preferredLanguage: 'fr', timezone: 'Asia/Kathmandu' })
        .success,
    ).toBe(false);
  });

  it('rejects a bad time zone in the settings form', () => {
    const result = settingsUpdateSchema.safeParse({
      displayName: 'Owner',
      preferredLanguage: 'ne',
      timezone: 'Mars/Olympus',
    });
    expect(result.success).toBe(false);
  });
});
