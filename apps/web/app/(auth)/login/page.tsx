import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';
import { authErrorMessage } from '@/lib/auth/error-messages';
import { safeRedirectPath } from '@services/authentication/safe-redirect';
import { getPublicEnv } from '@services/config/env';
import { ConfigError } from '@services/config/env';

export const metadata: Metadata = { title: 'Sign in' };

/** Reads the query string on the server. The form is a client component. */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; auth_error?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next, '/dashboard');

  let googleEnabled = false;
  try {
    googleEnabled = getPublicEnv().googleEnabled;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Sign in</h1>
        <p className="mt-1 text-sm text-slate-600">Use your email and password.</p>
      </div>
      <LoginForm
        next={next}
        googleEnabled={googleEnabled}
        linkMessage={authErrorMessage(params.auth_error)}
      />
    </div>
  );
}
