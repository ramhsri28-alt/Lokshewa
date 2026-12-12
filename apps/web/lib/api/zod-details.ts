import type { ZodError } from 'zod';

/** Turn a Zod error into the `details` map of the API error shape. */
export function zodErrorDetails(error: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'form';
    details[key] = [...(details[key] ?? []), issue.message];
  }
  return details;
}
