'use client';

import { useActionState } from 'react';
import { updateSettingsAction } from '@/app/actions/settings';
import { Button } from '@/components/ui/button';
import { Field, TextInput, inputClassName } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { LANGUAGES, LIMITS } from '@shared/constants/app';

export function SettingsForm({
  displayName,
  preferredLanguage,
  timezone,
  themePreference,
}: {
  displayName: string;
  preferredLanguage: string;
  timezone: string;
  themePreference: string;
}) {
  const [state, formAction, pending] = useActionState(updateSettingsAction, initialFormState);

  return (
    <div className="space-y-4">
      <FormMessage state={state} />
      <form action={formAction} className="space-y-4" noValidate>
        <Field id="displayName" label="Display name">
          <TextInput
            id="displayName"
            name="displayName"
            type="text"
            defaultValue={displayName}
            maxLength={LIMITS.displayNameMax}
          />
        </Field>

        <Field id="preferredLanguage" label="Preferred language">
          <select
            id="preferredLanguage"
            name="preferredLanguage"
            defaultValue={preferredLanguage}
            className={inputClassName}
          >
            {LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>
                {language.label}
              </option>
            ))}
          </select>
        </Field>

        <Field id="timezone" label="Time zone" hint="IANA name, for example Asia/Kathmandu.">
          <TextInput
            id="timezone"
            name="timezone"
            type="text"
            defaultValue={timezone}
            maxLength={64}
            required
          />
        </Field>

        <Field id="themePreference" label="Theme">
          <select
            id="themePreference"
            name="themePreference"
            defaultValue={themePreference}
            className={inputClassName}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Field>

        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save settings'}
        </Button>
      </form>
    </div>
  );
}
