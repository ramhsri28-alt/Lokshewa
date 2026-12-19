'use client';

import { useEffect, useState, useTransition } from 'react';
import { useActionState } from 'react';
import { saveAiProviderAction, fetchAiModelsAction } from '@/app/actions/settings';
import { Button } from '@/components/ui/button';
import { Field, TextInput, inputClassName } from '@/components/ui/field';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';
import { AI_KEY_MAX } from '@shared/schemas/ai-settings';
import {
  AI_PROVIDER_AUTO_MODEL,
  AI_PROVIDER_PRESETS,
  aiProviderIdFromBaseUrl,
} from '@shared/constants/ai-providers';

interface ModelOption {
  id: string;
  name: string;
}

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

  const initialProvider = aiProviderIdFromBaseUrl(baseUrl);
  const [provider, setProvider] = useState(initialProvider);
  const preset = (AI_PROVIDER_PRESETS.find((item) => item.id === provider) ?? AI_PROVIDER_PRESETS[0])!;

  const [apiKey, setApiKey] = useState('');
  const [selectedModel, setSelectedModel] = useState(model || AI_PROVIDER_AUTO_MODEL);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [isFetching, startFetching] = useTransition();

  const derivedBaseUrl = preset.baseUrl;

  async function loadModels(keyOverride?: string) {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const result = await fetchAiModelsAction(provider, keyOverride ?? apiKey);
      if (result.error) {
        setModelsError(result.error);
        setModels(result.models ?? []);
      } else {
        setModels(result.models ?? []);
      }
    } catch {
      setModelsError('Loading models failed. Try again.');
    } finally {
      setModelsLoading(false);
    }
  }

  useEffect(() => {
    if (hasKey) {
      startFetching(() => {
        void loadModels('');
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleProviderChange(next: string) {
    setProvider(next);
    setModels([]);
    setModelsError(null);
    setSelectedModel(AI_PROVIDER_AUTO_MODEL);
    if (hasKey && !apiKey) {
      startFetching(() => {
        void loadModels('');
      });
    }
  }

  const modelOptions: ModelOption[] = [...models];
  if (
    selectedModel &&
    selectedModel !== AI_PROVIDER_AUTO_MODEL &&
    !modelOptions.some((item) => item.id === selectedModel)
  ) {
    modelOptions.unshift({ id: selectedModel, name: selectedModel });
  }

  return (
    <div className="space-y-4">
      <FormMessage state={state} />
      <form action={formAction} className="space-y-4" noValidate>
        <Field id="aiProvider" label="Provider">
          <select
            id="aiProvider"
            value={provider}
            onChange={(event) => handleProviderChange(event.target.value)}
            className={inputClassName}
          >
            {AI_PROVIDER_PRESETS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          id="aiBaseUrl"
          label="Server address (automatic)"
          hint="Filled in for the selected provider. You do not need to type it."
        >
          <TextInput
            id="aiBaseUrl"
            name="baseUrl"
            type="url"
            value={derivedBaseUrl}
            readOnly
            maxLength={500}
            required
            autoComplete="off"
          />
        </Field>

        <Field id="aiApiKey" label="API key">
          <div className="flex gap-2">
            <TextInput
              id="aiApiKey"
              name="apiKey"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              maxLength={AI_KEY_MAX}
              required={!hasKey}
              autoComplete="new-password"
              placeholder={hasKey ? 'Saved — leave empty to keep it' : 'Paste your key here'}
              className="flex-1"
            />
            <Button
              type="button"
              variant="secondary"
              disabled={modelsLoading || isFetching}
              onClick={() => void loadModels()}
            >
              {modelsLoading || isFetching ? 'Loading…' : 'Load models'}
            </Button>
          </div>
          {hasKey ? (
            <p className="mt-1 text-xs text-slate-500">
              A key is saved. Type a new key only to replace it. The saved key is never shown.
            </p>
          ) : (
            <p className="mt-1 text-xs text-slate-500">
              Paste a new key from your provider. Never put a key in chat.
            </p>
          )}
        </Field>

        <Field
          id="aiModel"
          label="Model"
          hint={
            modelsError
              ? modelsError
              : models.length > 0
                ? 'Pick a model, or choose Auto to let the app decide.'
                : 'Click "Load models" after entering a key.'
          }
        >
          <select
            id="aiModel"
            name="model"
            value={selectedModel}
            onChange={(event) => setSelectedModel(event.target.value)}
            className={inputClassName}
            required
          >
            <option value={AI_PROVIDER_AUTO_MODEL}>Auto (app picks a good model)</option>
            {modelOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        {modelsError ? (
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => void loadModels()}>
              Retry
            </Button>
          </div>
        ) : null}

        {updatedAt ? <p className="text-xs text-slate-500">Last saved: {updatedAt}</p> : null}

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