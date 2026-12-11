# apps/web

**State** Stage 1: a running Next.js app with authentication, a protected placeholder
dashboard and settings. No study features.

## Responsibility

Presentation only: pages, layouts, reusable components, route handlers, and the thin
Next.js adapters for cookies and redirects. Business rules and database calls live in
`services/` and `modules/`.

## Layout

```
apps/web/
├── app/
│   ├── layout.tsx            Root layout
│   ├── page.tsx              "/" entry point
│   ├── (auth)/               login, signup, reset-password (public)
│   ├── auth/callback/        OAuth + email link handler (route handler)
│   ├── dashboard/            protected placeholder dashboard
│   ├── settings/             protected profile and preference settings
│   ├── actions/              server actions (auth, settings)
│   └── api/v1/               session, profile, preferences
├── components/
│   ├── auth/                 forms and sign-out
│   ├── settings/             settings form
│   └── ui/                   button, field, message, empty state, config notice
├── lib/
│   ├── api/responses.ts      JSON success and error helpers
│   ├── auth/                 page guard, error messages
│   ├── supabase/server.ts    Next cookies -> Supabase server client
│   ├── form-state.ts         shared form state type
│   └── route-guard.ts        pure proxy decision
├── proxy.ts                  session refresh + page protection (Next 16 name)
└── next.config.ts            security headers, repo root tracing
```

## Rules

- No business rule in a component.
- No Supabase import in a component. Forms call server actions or fetch `/api/v1/*`.
- The user id comes from the verified session, never from a form field.
- Every screen is plain. The final design replaces this folder only.

## Commands

Run from the repository root:

```
npm run dev        # http://localhost:3000
npm run lint
npm run typecheck
npm run test
npm run build
```

Setup steps: [docs/setup/local-development.md](../../docs/setup/local-development.md).
