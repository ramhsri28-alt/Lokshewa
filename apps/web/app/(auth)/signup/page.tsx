import type { Metadata } from 'next';
import { SignUpForm } from '@/components/auth/signup-form';
import { ConfigError, getServerEnv } from '@services/config/env';

export const metadata: Metadata = { title: 'Create an account' };

export default function SignUpPage() {
  let inviteMode = false;
  let mode: string = 'closed';
  try {
    const env = getServerEnv();
    mode = env.registrationMode;
    inviteMode = env.registrationMode === 'invite';
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Create an account</h1>
        <p className="mt-1 text-sm text-slate-600">
          This is a personal project. New accounts follow the registration policy.
        </p>
      </div>

      {mode === 'closed' ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800">
          New accounts are turned off right now. The owner creates the account in the Supabase
          dashboard and then signs in. See docs/setup/registration-policy.md.
        </div>
      ) : null}

      {mode === 'open' ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800">
          Open registration is on. Anyone with this address can create an account. Use it only on
          purpose.
        </div>
      ) : null}

      <SignUpForm inviteMode={inviteMode} />
    </div>
  );
}
