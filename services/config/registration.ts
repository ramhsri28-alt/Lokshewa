import type { RegistrationMode } from '../../shared/constants/app';

/**
 * Account registration policy.
 *
 * This app is personal, so public registration is off unless the owner turns it
 * on. The default is `closed`, set in `services/config/env.ts`.
 *
 * - `closed` public sign-up is refused. The owner account is created by hand in
 *   the Supabase dashboard (see docs/setup/registration-policy.md).
 * - `invite` sign-up needs the value of `SIGNUP_INVITE_CODE`.
 * - `open`   anyone who reaches /signup can create an account. Use only when
 *   you really want another account.
 */

export type RegistrationRefusalReason =
  | 'registration_closed'
  | 'invite_code_required'
  | 'invite_code_invalid';

export interface RegistrationDecision {
  allowed: boolean;
  reason?: RegistrationRefusalReason;
}

export interface RegistrationInput {
  mode: RegistrationMode;
  configuredInviteCode?: string | undefined;
  suppliedInviteCode?: string | undefined;
}

/** Pure decision function. The message text lives in the UI, not here. */
export function evaluateRegistration(input: RegistrationInput): RegistrationDecision {
  switch (input.mode) {
    case 'open':
      return { allowed: true };
    case 'closed':
      return { allowed: false, reason: 'registration_closed' };
    case 'invite': {
      const configured = input.configuredInviteCode?.trim();
      if (!configured) {
        // Misconfiguration: refuse rather than silently allow.
        return { allowed: false, reason: 'registration_closed' };
      }
      const supplied = input.suppliedInviteCode?.trim();
      if (!supplied) {
        return { allowed: false, reason: 'invite_code_required' };
      }
      if (supplied !== configured) {
        return { allowed: false, reason: 'invite_code_invalid' };
      }
      return { allowed: true };
    }
    default:
      return { allowed: false, reason: 'registration_closed' };
  }
}
