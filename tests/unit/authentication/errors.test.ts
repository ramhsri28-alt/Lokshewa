import { describe, expect, it } from 'vitest';
import { mapAuthError } from '@services/authentication/errors';
import { mapDatabaseError } from '@services/database/errors';

describe('authentication error mapping', () => {
  it('maps bad credentials without echoing the email', () => {
    const error = mapAuthError({ code: 'invalid_credentials', status: 400 });
    expect(error.code).toBe('invalid_credentials');
    expect(error.message.toLowerCase()).toContain('email or password');
    expect(error.message).not.toContain('@');
  });

  it('asks for email confirmation', () => {
    expect(mapAuthError({ code: 'email_not_confirmed' }).code).toBe('email_not_confirmed');
  });

  it('maps a rate limit', () => {
    expect(mapAuthError({ code: 'over_email_send_rate_limit', status: 429 }).code).toBe(
      'rate_limited',
    );
  });

  it('maps an unconfigured provider', () => {
    expect(mapAuthError({ code: 'provider_not_enabled' }).code).toBe('provider_not_configured');
  });

  it('maps an expired session', () => {
    expect(mapAuthError({ code: 'session_not_found' }).code).toBe('unauthenticated');
  });

  it('falls back to a safe generic message', () => {
    const error = mapAuthError({ code: 'something_new', message: 'KEY=secret-value' });
    expect(error.code).toBe('server_error');
    expect(error.message).not.toContain('secret-value');
  });

  it('never leaks a vendor message', () => {
    const error = mapAuthError({ status: 500, message: 'internal stack trace at line 12' });
    expect(JSON.stringify(error)).not.toContain('stack trace');
  });
});

describe('database error mapping', () => {
  it('maps a unique violation to invalid input', () => {
    expect(mapDatabaseError({ code: '23505' }).code).toBe('invalid_input');
  });

  it('maps an RLS refusal to forbidden', () => {
    expect(mapDatabaseError({ code: '42501' }).code).toBe('forbidden');
  });

  it('maps a missing row to not found', () => {
    expect(mapDatabaseError({ code: 'PGRST116' }).code).toBe('not_found');
  });

  it('maps an unknown code to server error without the vendor text', () => {
    const error = mapDatabaseError({ code: 'XX000', message: 'secret table detail' });
    expect(error.code).toBe('server_error');
    expect(JSON.stringify(error)).not.toContain('secret table detail');
  });
});
