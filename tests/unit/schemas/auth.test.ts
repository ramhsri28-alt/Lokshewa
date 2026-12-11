import { describe, expect, it } from 'vitest';
import {
  emailSchema,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
} from '@shared/schemas/auth';

describe('email and password input', () => {
  it('normalises the email to lower case and trims it', () => {
    expect(emailSchema.parse('  User@Example.COM ')).toBe('user@example.com');
  });

  it('rejects a malformed email', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
  });

  it('rejects a short password', () => {
    expect(signUpSchema.safeParse({ email: 'a@b.com', password: 'short' }).success).toBe(false);
  });

  it('accepts a valid sign-up', () => {
    const result = signUpSchema.safeParse({
      email: 'owner@example.com',
      password: 'a-good-password',
      displayName: 'Owner',
    });
    expect(result.success).toBe(true);
  });

  it('turns an empty display name into undefined', () => {
    const result = signUpSchema.parse({
      email: 'owner@example.com',
      password: 'a-good-password',
      displayName: '   ',
    });
    expect(result.displayName).toBeUndefined();
  });

  it('requires both fields to sign in', () => {
    expect(signInSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });

  it('reports field names for form errors', () => {
    const result = signInSchema.safeParse({ email: 'bad', password: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = new Set(result.error.issues.map((issue) => issue.path.join('.')));
      expect(fields.has('email')).toBe(true);
      expect(fields.has('password')).toBe(true);
    }
  });

  it('accepts a long but allowed password', () => {
    expect(newPasswordSchema.safeParse({ password: 'x'.repeat(72) }).success).toBe(true);
    expect(newPasswordSchema.safeParse({ password: 'x'.repeat(73) }).success).toBe(false);
  });
});
