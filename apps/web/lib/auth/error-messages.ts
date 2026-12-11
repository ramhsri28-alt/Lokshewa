export type AuthErrorParam =
  | 'config'
  | 'link_invalid'
  | 'provider_denied'
  | 'provider_not_configured';

/** Map the `auth_error` query value to a short, safe message. */
export function authErrorMessage(value: string | undefined): string | null {
  switch (value) {
    case 'config':
      return 'Supabase is not configured on the server yet.';
    case 'link_invalid':
      return 'That link is not valid any more. Sign in or request a new link.';
    case 'provider_denied':
      return 'Google sign-in was cancelled.';
    case 'provider_not_configured':
      return 'Google sign-in is not configured for this project yet.';
    default:
      return null;
  }
}
