'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { setNewPasswordAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { LIMITS, ROUTES } from '@shared/constants/app';

export function SetNewPasswordForm() {
  const [state, formAction, pending] = useActionState(setNewPasswordAction, initialFormState);

  return (
    <div className="space-y-6">
      <FormMessage state={state} />
      <form action={formAction} className="space-y-4" noValidate>
        <Field id="password" label="New password" hint={`At least ${LIMITS.passwordMin} characters.`}>
          <TextInput
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={LIMITS.passwordMin}
            required
          />
        </Field>
        <Field id="confirmPassword" label="New password again">
          <TextInput
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={LIMITS.passwordMin}
            required
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save new password'}
        </Button>
      </form>
      {state.status === 'success' ? (
        <p className="text-sm">
          <Link href={ROUTES.dashboard}>Open the dashboard</Link>
        </p>
      ) : (
        <p className="text-sm text-slate-600">
          <Link href={ROUTES.resetPassword}>Request a new link</Link>
        </p>
      )}
    </div>
  );
}
