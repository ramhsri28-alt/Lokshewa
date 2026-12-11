# Google Sign-In Setup

Google OAuth is implemented in code. It stays **off** until you create credentials and
turn on a flag. Email and password work without any of this.

No Google credential is invented, stored or committed here.

## How the code behaves now

| Situation | Behaviour |
|---|---|
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` is not `true` | The button is visible but disabled, with a short note |
| Provider not enabled in Supabase | The action returns "Google sign-in is not configured for this project yet" |
| User closes the Google window | `/auth/callback` returns to `/login?auth_error=provider_denied` with a message |
| Success | `/auth/callback` exchanges the code, then redirects to a safe same-site path |

The redirect target is always checked by `safeRedirectPath`, so a crafted `next` value
cannot send the user to another site.

## Steps

### 1. Google Cloud Console

1. Open <https://console.cloud.google.com/> and create (or pick) a project.
2. **APIs & Services → OAuth consent screen**: choose *External*, fill the app name and
   your email. Keep it in *Testing* while you develop, and add your own Google account as
   a test user.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**.
4. Application type: **Web application**.
5. Authorised JavaScript origins: `http://localhost:3000`
6. Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`

   This is the Supabase callback, **not** your app URL. Supabase receives the Google
   response and then redirects to your app.
7. Copy the **Client ID** and **Client secret**. Keep the secret out of the repository.

### 2. Supabase

1. Dashboard → **Authentication → Providers → Google**: enable it.
2. Paste the Client ID and Client secret. Save.
3. Dashboard → **Authentication → URL Configuration**:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/auth/callback`

### 3. App

In `apps/web/.env.local`:

```
NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Restart `npm run dev`. The Google button becomes active.

## Test the flow

1. Open `http://localhost:3000/login`.
2. Click **Continue with Google**.
3. Pick the test account.
4. You land on `/dashboard` with a session.

The first Google sign-in creates an `auth.users` row, and the database trigger creates
the matching `profiles` and `user_preferences` rows.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `redirect_uri_mismatch` from Google | The Supabase callback is not in the allowed list | Add `https://<project-ref>.supabase.co/auth/v1/callback` exactly |
| Return to `/login?auth_error=provider_denied` | The window was closed, or the account is not a test user | Add the account as a test user |
| "Google sign-in is not configured" | Provider disabled in Supabase, or the app flag is off | Enable both |
| Signed in with Google but `/dashboard` is empty | Trigger missing | Apply both migrations |

## What this does not do

- No refresh-token storage of your own.
- No Google API scopes beyond basic profile and email.
- No account linking UI. A Google account and an email account with the same address are
  separate Supabase users unless you link them by hand.
