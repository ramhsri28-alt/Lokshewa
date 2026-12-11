import type { FormState } from '@/lib/form-state';

/** Shows a form result. Errors are announced to assistive technology. */
export function FormMessage({ state }: { state: FormState }) {
  if (state.status === 'idle' || !state.message) return null;

  const isError = state.status === 'error';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={
        isError
          ? 'rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800'
          : 'rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800'
      }
    >
      <p>{state.message}</p>
      {state.details ? (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {Object.entries(state.details).flatMap(([field, messages]) =>
            messages.map((message) => <li key={`${field}:${message}`}>{message}</li>),
          )}
        </ul>
      ) : null}
    </div>
  );
}
