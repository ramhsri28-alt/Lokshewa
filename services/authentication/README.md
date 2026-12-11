# services/authentication

**State** Implemented in Stage 1.

## Responsibility

Sign-in, sign-out, session reading and the checks that every page and route uses.
The only layer that calls `supabase.auth`.

## Files

| File | Exports |
|---|---|
| `auth-service.ts` | `signInWithPassword`, `signUpWithPassword`, `signOut`, `requestPasswordReset`, `updatePassword`, `signInWithGoogle`, `exchangeCodeForSession`, `verifyEmailToken` |
| `session.ts` | `getSignedInUser` — verified claims only |
| `errors.ts` | `mapAuthError` — safe codes and messages |
| `safe-redirect.ts` | `safeRedirectPath` — blocks open redirects |

## Rules

- Input is validated with `shared/schemas/auth.ts` before any call.
- Success and failure both return `ApiResult`, never a thrown vendor error.
- The user id comes from `auth.getClaims()`. Never from a form field, a header or
  `auth.getSession()`.
- No redirect in this layer: redirects belong to `apps/web`.
- No secret, no vendor message and no email address in an error.
- Sign-up goes through the registration policy in `services/config/registration.ts`.
- Row-level security backs up these checks. Both must agree.

## Not here

What a user may study, scoring, progress. Those are module rules.
