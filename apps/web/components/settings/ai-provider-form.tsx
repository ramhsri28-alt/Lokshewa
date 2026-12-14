'use client';

import { useActionState } from 'react';
import { saveAiProviderAction } from '@/app/actions/settings';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { AI_KEY_MAX } from '@shared/schemas/ai-settings';

export function AiProviderForm({
  baseUrl,
  model,
  hasKey,
  updatedAt,
}: {
  baseUrl: string;
  model: string;
  hasKey: boolean;
  updatedAt: string | null;
}) {
  const [state, formAction, pending] = useActionState(saveAiProviderAction, initialFormState);

  return (
    <div className="space-y-4">
      <FormMessage state={state} />
      <form action={formAction} className="space-y-4" noValidate>
        <Field
          id="aiBaseUrl"
          label="Server address"
          hint="For Gemini: https://generativelanguage.googleapis.com/v1beta/openai"
        >
          <TextInput
            id="aiBaseUrl"
            name="baseUrl"
            type="url"
            defaultValue={baseUrl}
            maxLength={500}
            required
            autoComplete="off"
          />
        </Field>

        <Field id="aiModel" label="Model name" hint="Copy the exact model name from Google AI Studio.">
          <TextInput
            id="aiModel"
            name="model"
            type="text"
            defaultValue={model}
            maxLength={200}
            required
            autoComplete="off"
          />
        </Field>

        <Field
          id="aiApiKey"
          label="API key"
          hint={
            hasKey
              ? 'A key is saved. Type a new key only to replace it. The saved key is never shown.'
              : 'Paste a new key from Google AI Studio. Never put a key in chat.'
          }
        >
          <TextInput
            id="aiApiKey"
            name="apiKey"
            type="password"
            maxLength={AI_KEY_MAX}
            required={!hasKey}
            autoComplete="new-password"
            placeholder={hasKey ? 'Saved — leave empty to keep it' : 'Paste your key here'}
          />
        </Field>

        {updatedAt ? (
          <p className="text-xs text-slate-500">Last saved: {updatedAt}</p>
        ) : null}

        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save AI settings'}
        </Button>
      </form>
      <p className="text-xs text-slate-500">
        Only the owner account can save or read this. The key is stored in this project&apos;s
        database and is never shown on the website.
      </p>
    </div>
  );
}
