/**
 * Only allow a same-site, absolute path as a redirect target.
 * This blocks open redirects such as `//evil.example` or `https://evil.example`.
 */
export function safeRedirectPath(
  candidate: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!candidate) return fallback;
  const value = candidate.trim();
  if (value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith('/')) return fallback;
  if (value.startsWith('//')) return fallback;
  if (value.includes('\\')) return fallback;
  // Reject control characters and a scheme in disguise (`/x:y`).
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(value)) return fallback;
  return value;
}
