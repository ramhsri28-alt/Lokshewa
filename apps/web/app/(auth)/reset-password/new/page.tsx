import type { Metadata } from 'next';
import Link from 'next/link';
import { SetNewPasswordForm } from '@/components/auth/set-new-password-form';
import { getSignedInUser } from '@services/authentication/session';
import { ConfigError } from '@services/config/env';
import { ROUTES } from '@shared/constants/app';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function SetNewPasswordPage() {
  let hasSession = false;
  let configMissing = false;

  try {
    const supabase = await createServerSupabaseClient();
    hasSession = Boolean(await getSignedInUser(supabase));
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    configMissing = true;
  }

  if (configMissing) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">Choose a new password</h1>
        <p className="text-sm text-slate-700">
          Supabase is not configured on the server yet. See docs/setup/local-development.md.
        </p>
      </div>
    );
  }

  if (!hasSession) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">Choose a new password</h1>
        <p className="text-sm text-slate-700">
          This page needs an open reset link. Open the link from the email again, or request a new
          one.
        </p>
        <p className="text-sm">
          <Link href={ROUTES.resetPassword}>Request a new link</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Choose a new password</h1>
        <p className="mt-1 text-sm text-slate-600">Then sign in with the new password.</p>
      </div>
      <SetNewPasswordForm />
    </div>
  );
}
