import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  getPublicEnv,
  parsePublicEnv,
  parseServerEnv,
} from '@services/config/env';

const validPublic = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrstuvwxyz',
};

describe('public environment validation', () => {
  it('accepts a valid Supabase URL and publishable key', () => {
    const config = parsePublicEnv(validPublic);
    expect(config.supabaseUrl).toBe('https://abcdefghijklmnop.supabase.co');
    expect(config.supabasePublishableKey).toBe(validPublic.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    expect(config.googleEnabled).toBe(false);
  });

  it('removes trailing slashes from the URL', () => {
    const config = parsePublicEnv({
      ...validPublic,
      NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co/',
    });
    expect(config.supabaseUrl).toBe('https://abcdefghijklmnop.supabase.co');
  });

  it('reads the Google switch as a boolean', () => {
    expect(parsePublicEnv({ ...validPublic, NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: 'true' }).googleEnabled).toBe(
      true,
    );
    expect(parsePublicEnv({ ...validPublic, NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: 'false' }).googleEnabled).toBe(
      false,
    );
  });

  it('fails with the variable name when the URL is missing', () => {
    try {
      parsePublicEnv({ ...validPublic, NEXT_PUBLIC_SUPABASE_URL: undefined });
      throw new Error('expected a ConfigError');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain('NEXT_PUBLIC_SUPABASE_URL');
    }
  });

  it('rejects a key that is too short', () => {
    expect(() => parsePublicEnv({ ...validPublic, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'short' })).toThrow(
      ConfigError,
    );
  });

  it('never returns a server-only value in the public shape', () => {
    const config = parsePublicEnv({
      ...validPublic,
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-value-must-not-leak',
    });
    expect(JSON.stringify(config)).not.toContain('service-role-value-must-not-leak');
    expect(Object.keys(config)).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  it('throws on read when the process has no values', () => {
    expect(() => getPublicEnv()).toThrow(ConfigError);
  });
});

describe('server environment validation', () => {
  it('defaults registration to closed', () => {
    expect(parseServerEnv({}).registrationMode).toBe('closed');
  });

  it('accepts the invite mode with a code', () => {
    const config = parseServerEnv({
      REGISTRATION_MODE: 'invite',
      SIGNUP_INVITE_CODE: 'a-long-invite-code',
    });
    expect(config.registrationMode).toBe('invite');
    expect(config.inviteCode).toBe('a-long-invite-code');
  });

  it('refuses the invite mode without a code', () => {
    expect(() => parseServerEnv({ REGISTRATION_MODE: 'invite' })).toThrow(ConfigError);
  });

  it('rejects an unknown mode', () => {
    expect(() => parseServerEnv({ REGISTRATION_MODE: 'everyone' })).toThrow(ConfigError);
  });
});
