'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { requestPasswordResetAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { ROUTES } from '@shared/constants/app';

export function ResetPasswordRequestForm() {
  const [state, formAction, pending] = useActionState(
    requestPasswordResetAction,
    initialFormState,
  );

  return (
    <div className="space-y-6">
      <FormMessage state={state} />
      <form action={formAction} className="space-y-4" noValidate>
        <Field id="email" label="Email" hint="The reset link goes to this address.">
          <TextInput id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
      <p className="text-sm text-slate-600">
        <Link href={ROUTES.login}>Back to sign in</Link>
      </p>
    </div>
  );
}
