'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { googleSignInAction, signInAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { ROUTES } from '@shared/constants/app';

export function LoginForm({
  next,
  googleEnabled,
  linkMessage,
}: {
  next: string;
  googleEnabled: boolean;
  linkMessage: string | null;
}) {
  const [state, formAction, pending] = useActionState(signInAction, initialFormState);
  const [googleState, googleAction, googlePending] = useActionState(
    googleSignInAction,
    initialFormState,
  );

  return (
    <div className="space-y-6">
      {linkMessage ? (
        <div role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800">
          {linkMessage}
        </div>
      ) : null}

      <FormMessage state={state} />

      <form action={formAction} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <Field id="email" label="Email">
          <TextInput
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-describedby="email-hint"
          />
        </Field>
        <Field id="password" label="Password">
          <TextInput
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="text-sm text-slate-600">
        <Link href={ROUTES.resetPassword}>Forgot your password?</Link>
      </p>

      <div className="space-y-3 border-t border-slate-200 pt-6">
        <FormMessage state={googleState} />
        <form action={googleAction}>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="secondary" disabled={googlePending || !googleEnabled}>
            {googlePending ? 'Opening Google…' : 'Continue with Google'}
          </Button>
        </form>
        {!googleEnabled ? (
          <p className="text-xs text-slate-500">
            Google sign-in is turned off until it is configured. Email and password work now.
          </p>
        ) : null}
      </div>

      <p className="text-sm text-slate-600">
        No account yet? <Link href={ROUTES.signup}>Create one</Link>.
      </p>
    </div>
  );
}
