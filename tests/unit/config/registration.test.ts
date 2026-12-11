import { describe, expect, it } from 'vitest';
import { evaluateRegistration } from '@services/config/registration';

describe('registration policy', () => {
  it('refuses when the mode is closed', () => {
    expect(evaluateRegistration({ mode: 'closed' })).toEqual({
      allowed: false,
      reason: 'registration_closed',
    });
  });

  it('allows anyone when the mode is open', () => {
    expect(evaluateRegistration({ mode: 'open' })).toEqual({ allowed: true });
  });

  it('asks for the invite code when it is missing', () => {
    expect(
      evaluateRegistration({ mode: 'invite', configuredInviteCode: 'invite-1234' }),
    ).toEqual({ allowed: false, reason: 'invite_code_required' });
  });

  it('refuses a wrong invite code', () => {
    expect(
      evaluateRegistration({
        mode: 'invite',
        configuredInviteCode: 'invite-1234',
        suppliedInviteCode: 'invite-9999',
      }),
    ).toEqual({ allowed: false, reason: 'invite_code_invalid' });
  });

  it('allows the matching invite code', () => {
    expect(
      evaluateRegistration({
        mode: 'invite',
        configuredInviteCode: 'invite-1234',
        suppliedInviteCode: '  invite-1234  ',
      }),
    ).toEqual({ allowed: true });
  });

  it('refuses instead of allowing when invite mode has no configured code', () => {
    expect(
      evaluateRegistration({ mode: 'invite', suppliedInviteCode: 'anything' }),
    ).toEqual({ allowed: false, reason: 'registration_closed' });
  });
});
