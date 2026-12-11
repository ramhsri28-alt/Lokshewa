# Deployment

**Nothing is deployed and nothing is configured.** This page records the intended plan.

## Direction

- Free tier first. The project has one user and low traffic.
- Web app: Next.js, hosted on a free tier (candidate: Vercel Hobby).
- Database, auth and storage: Supabase free tier.
- Background jobs: serverless scheduled functions or a free scheduler, decided in Stage 9.
- No paid service without the owner's approval.

## Rules

- No deployment happens before Stage 10 review.
- No secret is added to the repository. Hosting secrets live in the host's dashboard.
- A deploy must be possible from `main` alone, with no manual local build.
- Build output is not committed.
- The deployment workflow file arrives only when it is needed (Stage 10), not before.

## Environments

| Environment | Purpose | Status |
|---|---|---|
| Local | Development and tests | Not set up |
| Staging | Optional; verify migrations | Not planned yet |
| Production | Personal use | Not created |

## Free-tier limits

See [free-tier.md](free-tier.md) for the limits that shape the design, and the rule about
promising unlimited processing.

## Future deployment workflow (documented, not created)

```
push to main
  → CI: install, typecheck, lint, unit tests
  → build
  → apply pending migrations to the target database
  → deploy the web app
  → smoke check: the home page and one API route respond
```

A failed migration stops the deploy. A failed smoke check marks the deploy failed and
keeps the previous version live.
