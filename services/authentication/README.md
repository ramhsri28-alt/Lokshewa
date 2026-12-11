# services/authentication

**State** Empty. Planned for Stage 1.

## Responsibility

Sign-in, session reading and the authorization checks that every API route uses.

## Planned surface

- `signIn()`, `signOut()`, `getSession()`.
- `requireUser()` — returns the user or an `unauthenticated` error.
- `assertOwner(resourceOwnerId)` — one place for ownership checks.

## Must not do

- Put a role check inside a component.
- Treat a hidden button as access control.
- Store a token in a place a script can read.
- Decide what a user may study. That is a module rule.

## Rules

- One user, one account. No public sign-up flow at this stage.
- The sign-in method is open question Q5. Decide it with an ADR before Stage 1 code.
- The server checks the session on every request.
- Row-level security backs up these checks. Both must agree.
