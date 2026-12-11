# apps/web

**State** Placeholder. No Next.js app, no dependencies and no UI are created at this stage.

## Responsibility (from Stage 1)

Presentation only: pages, layout, components, design tokens, and the API route handlers that
sit at the boundary.

## Planned layout

```
apps/web/
├── app/
│   ├── (auth)/           sign-in route
│   ├── (study)/          syllabus, practice, notes, progress
│   └── api/v1/           route handlers: validate, check session, call a module
├── components/           reusable, no business rules
├── styles/               design tokens: colour, spacing, type scale
└── lib/                  small client helpers: fetch wrapper, form state
```

## Rules

- No business rule in a component. Call an API endpoint instead.
- No direct database or provider access from the browser.
- No hardcoded counts, time or marks. Read them from the API.
- All request and response shapes come from `shared/schemas`.
- Design tokens live in one place, so the final design can replace them.

## UI is temporary

The final UI/UX will be designed later, possibly in another tool. Therefore:

- Keep every screen plain.
- Keep logic out of the markup.
- Do not polish. Do not add animation, a theme or a design system now.
- A full redesign must only touch this folder.

## Not here

Business logic, scoring, OMR, OCR, AI calls, database queries, migrations.
