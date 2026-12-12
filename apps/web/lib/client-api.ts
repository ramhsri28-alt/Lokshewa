/** Small browser helper for the temporary JSON API. Keeps fetch handling out of the components. */

export interface ClientResult<T> {
  ok: boolean;
  data: T | null;
  message: string | null;
}

interface ApiBody<T> {
  data: T | null;
  error: { code: string; message: string; details?: Record<string, string[]> } | null;
}

function messageFromDetails(details?: Record<string, string[]>): string | null {
  if (!details) return null;
  const first = Object.values(details)[0]?.[0];
  return first ?? null;
}

export async function requestJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<ClientResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as ApiBody<T> | null;
    if (!response.ok || !payload || payload.error) {
      return {
        ok: false,
        data: null,
        message:
          messageFromDetails(payload?.error?.details) ??
          payload?.error?.message ??
          'The request failed.',
      };
    }
    return { ok: true, data: payload.data, message: null };
  } catch {
    return { ok: false, data: null, message: 'The network request failed.' };
  }
}

export async function uploadForm<T>(url: string, form: FormData): Promise<ClientResult<T>> {
  try {
    const response = await fetch(url, { method: 'POST', body: form });
    const payload = (await response.json().catch(() => null)) as ApiBody<T> | null;
    if (!response.ok || !payload || payload.error) {
      return {
        ok: false,
        data: null,
        message:
          messageFromDetails(payload?.error?.details) ??
          payload?.error?.message ??
          'The upload failed.',
      };
    }
    return { ok: true, data: payload.data, message: null };
  } catch {
    return { ok: false, data: null, message: 'The network request failed.' };
  }
}
