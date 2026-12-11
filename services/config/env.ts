import { z } from 'zod';
import { LIMITS, REGISTRATION_MODES, type RegistrationMode } from '../../shared/constants/app';

/**
 * Environment validation.
 *
 * Rules:
 * - Validation runs when a value is needed, not at import time, so that a
 *   production build does not need real credentials.
 * - A public schema and a server schema are separate. A secret name never
 *   appears in the public shape, even if the variable is set.
 * - Error messages name the missing variable, never its value.
 */

export class ConfigError extends Error {
  readonly code = 'config_error' as const;

  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().trim().url('NEXT_PUBLIC_SUPABASE_URL must be an https URL.'),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .trim()
    .min(20, 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY looks too short.'),
  NEXT_PUBLIC_APP_URL: z.string().trim().url().optional().or(z.literal('')),
  NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: z.enum(['true', 'false']).optional().or(z.literal('')),
});

export interface PublicConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
  appUrl: string;
  googleEnabled: boolean;
}

export type EnvSource = Record<string, string | undefined>;

function flattenIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join(' ');
}

/** Validate the browser-safe values. Throws `ConfigError` with variable names only. */
export function parsePublicEnv(source: EnvSource): PublicConfig {
  const parsed = publicSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(
      `Supabase is not configured. ${flattenIssues(parsed.error)} See docs/setup/local-development.md.`,
    );
  }
  const value = parsed.data;
  return {
    supabaseUrl: value.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, ''),
    supabasePublishableKey: value.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    appUrl: value.NEXT_PUBLIC_APP_URL ? value.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '') : 'http://localhost:3000',
    googleEnabled: value.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === 'true',
  };
}

/**
 * Read the public values from the running process.
 * Next.js inlines `NEXT_PUBLIC_*` only with a static property access, so the
 * properties are written out here instead of spreading `process.env`.
 */
export function getPublicEnv(): PublicConfig {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED,
  });
}

const serverSchema = z
  .object({
    REGISTRATION_MODE: z.enum(REGISTRATION_MODES).optional(),
    SIGNUP_INVITE_CODE: z.string().trim().min(LIMITS.inviteCodeMin).max(200).optional(),
  })
  .superRefine((value, ctx) => {
    const mode = value.REGISTRATION_MODE ?? 'closed';
    if (mode === 'invite' && !value.SIGNUP_INVITE_CODE) {
      ctx.addIssue({
        code: 'custom',
        path: ['SIGNUP_INVITE_CODE'],
        message: 'SIGNUP_INVITE_CODE is required when REGISTRATION_MODE is "invite".',
      });
    }
    if (mode !== 'invite' && value.SIGNUP_INVITE_CODE) {
      // Not an error: the code is simply unused. Kept for an easy switch back.
    }
  });

export interface ServerConfig {
  registrationMode: RegistrationMode;
  inviteCode: string | undefined;
}

/** Validate the server-only values. Never call this from browser code. */
export function parseServerEnv(source: EnvSource): ServerConfig {
  const parsed = serverSchema.safeParse({
    REGISTRATION_MODE: source.REGISTRATION_MODE ?? undefined,
    SIGNUP_INVITE_CODE: source.SIGNUP_INVITE_CODE ?? undefined,
  });
  if (!parsed.success) {
    throw new ConfigError(`Server configuration is invalid. ${flattenIssues(parsed.error)}`);
  }
  return {
    registrationMode: parsed.data.REGISTRATION_MODE ?? 'closed',
    inviteCode: parsed.data.SIGNUP_INVITE_CODE,
  };
}

export function getServerEnv(): ServerConfig {
  return parseServerEnv({
    REGISTRATION_MODE: process.env.REGISTRATION_MODE,
    SIGNUP_INVITE_CODE: process.env.SIGNUP_INVITE_CODE,
  });
}
