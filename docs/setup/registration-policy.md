# Account Registration Policy

This is a personal application. Public sign-up is therefore **off by default**.

## The three modes

| `REGISTRATION_MODE` | Sign-up page | Who can create an account |
|---|---|---|
| `closed` (default) | Shows a notice, the form refuses | Nobody through the app. You create the account by hand |
| `invite` | Asks for an invite code | Anyone who has `SIGNUP_INVITE_CODE` |
| `open` | Works for everybody | Anyone who can reach `/signup` |

The check runs on the server in `services/config/registration.ts`. It is not a hidden
button: the sign-up server action refuses the request even if the form is posted directly.

If `REGISTRATION_MODE=invite` but `SIGNUP_INVITE_CODE` is missing or too short, the app
refuses all sign-ups. It never quietly falls back to open.

## Set up the owner account (recommended: `closed`)

1. Keep `REGISTRATION_MODE=closed` in `apps/web/.env.local`.
2. Supabase dashboard → **Authentication → Users → Add user**.
3. Enter your own email and a strong password. Confirm the email if the dashboard offers it.
4. Sign in at `/login`.
5. Optional: set a display name in `/settings`.

The database triggers create the `profiles` and `user_preferences` rows for this user.
No email address is hardcoded in the repository, because the owner's address is not
invented here.

## Set up an account with an invite code

1. Choose a long random code (16 characters or more).
2. In `apps/web/.env.local`:
   ```
   REGISTRATION_MODE=invite
   SIGNUP_INVITE_CODE=your-long-random-code
   ```
3. Restart `npm run dev`.
4. Open `/signup`, enter the code, create the account.
5. When you are done, set `REGISTRATION_MODE=closed` and remove the code.

The invite code is a server-only value. It never reaches the browser bundle.

## Use `open` only on purpose

`open` means any visitor who finds the address can create an account and use your free
database quota. Keep it for a short test, then turn it off. The sign-up page shows a
warning while it is on.

## Extra control in Supabase

Even with `open`, you can turn off new sign-ups at the provider:

Supabase dashboard → **Authentication → Providers → Email → Disable sign-ups**.

Do that if the app flag and the provider setting disagree. The server refuses first, so
turning it off there is a second lock, not a replacement for the app check.

## What is not implemented

- No email allow-list in the app.
- No organisation, team or shared workspace. Every record belongs to one user id.
- No admin panel.
