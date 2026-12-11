'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { signUpAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { LIMITS, ROUTES } from '@shared/constants/app';

export function SignUpForm({ inviteMode }: { inviteMode: boolean }) {
  const [state, formAction, pending] = useActionState(signUpAction, initialFormState);

  return (
    <div className="space-y-6">
      <FormMessage state={state} />

      <form action={formAction} className="space-y-4" noValidate>
        <Field id="displayName" label="Display name (optional)">
          <TextInput
            id="displayName"
            name="displayName"
            type="text"
            autoComplete="name"
            maxLength={LIMITS.displayNameMax}
          />
        </Field>
        <Field id="email" label="Email">
          <TextInput id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field id="password" label="Password" hint={`At least ${LIMITS.passwordMin} characters.`}>
          <TextInput
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={LIMITS.passwordMin}
            required
          />
        </Field>
        {inviteMode ? (
          <Field id="inviteCode" label="Invite code" hint="Required while registration is invite-only.">
            <TextInput id="inviteCode" name="inviteCode" type="text" autoComplete="off" required />
          </Field>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? 'Creating the account…' : 'Create account'}
        </Button>
      </form>

      <p className="text-sm text-slate-600">
        Already have an account? <Link href={ROUTES.login}>Sign in</Link>.
      </p>
    </div>
  );
}
