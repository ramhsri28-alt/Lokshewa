'use client';

import { useActionState } from 'react';
import { saveOnboardingAction } from '@/app/actions/settings';
import { Button } from '@/components/ui/button';
import { Field, TextInput, inputClassName } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { LANGUAGES } from '@shared/constants/app';

export function OnboardingCard({
  examDate,
  studyHoursPerDay,
  dailyQuestionTarget,
  preferredLanguage,
}: {
  examDate?: string | null;
  studyHoursPerDay?: number | null;
  dailyQuestionTarget?: number | null;
  preferredLanguage?: string;
} = {}) {
  const [state, formAction, pending] = useActionState(saveOnboardingAction, initialFormState);

  return (
    <section className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
      <h2 className="font-headline text-card-title text-ink-primary">Welcome! Set up your plan</h2>
      <p className="mt-1 text-body-md text-ink-secondary">
        Tell us your exam date and daily target. You can change these later in Settings.
      </p>
      <FormMessage state={state} />
      <form action={formAction} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
        <Field id="examDate" label="Exam date">
          <TextInput id="examDate" name="examDate" type="date" defaultValue={examDate ?? ''} required />
        </Field>
        <Field id="studyHoursPerDay" label="Study hours per day">
          <TextInput id="studyHoursPerDay" name="studyHoursPerDay" type="number" min="0.5" max="24" step="0.5" defaultValue={String(studyHoursPerDay ?? 2)} required />
        </Field>
        <Field id="dailyQuestionTarget" label="Daily question target">
          <TextInput id="dailyQuestionTarget" name="dailyQuestionTarget" type="number" min="1" max="500" defaultValue={String(dailyQuestionTarget ?? 20)} required />
        </Field>
        <Field id="preferredLanguage" label="Preferred language">
          <select id="preferredLanguage" name="preferredLanguage" defaultValue={preferredLanguage ?? 'ne'} className={inputClassName}>
            {LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>{language.label}</option>
            ))}
          </select>
        </Field>
        <input type="hidden" name="timezone" value="Asia/Kathmandu" />
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save and start'}</Button>
        </div>
      </form>
    </section>
  );
}
