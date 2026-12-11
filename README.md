# Loksewa Desk

A personal study platform for the Nepal Public Service Commission (PSC) **Nayab Subba** examination.

This repository holds the **architecture and development workflow only**. It contains no
application features yet. The goal of this stage is a clean, expandable structure that
supports all three examination papers from day one.

## Status

| Area | Status |
|---|---|
| Repository structure | Defined |
| Documentation | Defined |
| Development workflow | Defined |
| Application code | Not started |
| Database schema | Not created |
| Supabase project | Not configured |
| Deployment | Not configured |

## What this project is

- A **personal** preparation tool, not a public exam service.
- Built around **three examination papers**. Each paper is a separate module.
- Only Paper I gets detailed development at first. Paper II and Paper III have their
  structure in place but stay functionally empty until official PSC information is verified.

## Reading order

1. [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md) — the repository tree and layer rules.
2. [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) — stages, branch policy, review and checks.
3. [REQUIREMENTS.md](REQUIREMENTS.md) — scope, non-goals and open questions.
4. [ROADMAP.md](ROADMAP.md) — Stage 0 to Stage 10 with deliverables and exit criteria.
5. [CONTRIBUTING.md](CONTRIBUTING.md) — how a person or a coding agent adds work safely.
6. [docs/](docs/) — deeper notes: architecture decisions, database, API, security,
   deployment and examination rules.

## Proposed technology direction

These are preferences, not installed dependencies:

- Next.js with TypeScript for the web app.
- Supabase for database, authentication and storage.
- Modular AI provider adapters (Gemini for real-time voice; OpenRouter, NVIDIA NIM,
  Groq and other compatible providers supported later).
- Free-tier-first hosting.
- Responsive website first; a native mobile app later, if it proves feasible.

No service is installed, configured or paid for at this stage.

## Quick start

There is nothing to run yet. `apps/web` holds a placeholder only. When Stage 1 starts,
this section will get the real install and run commands.
