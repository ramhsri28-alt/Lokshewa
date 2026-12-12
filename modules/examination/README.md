# modules/examination

**State** Implemented. Rules and orchestration for the examination foundation. No syllabus
content, no questions, no results.

## Responsibility

The examination rules that every paper shares: paper activation, configuration validation
and approval, scoring, syllabus versioning, the attempt lifecycle, readiness states and the
attempt service.

## Files

| File | Exports |
|---|---|
| `papers.ts` | `isPaperCode`, `isReservedPaper`, `paperActivationBlockers`, `canActivatePaper`, `canChangePaperStatus` |
| `configuration.ts` | `validateConfiguration`, `missingConfigurationFields`, `canApproveConfiguration`, `isUsableConfiguration`, `canStartAttempt`, `canTransitionConfiguration`, `summarizeConfiguration` |
| `scoring.ts` | `evaluateResponse`, `summarizeScore`, `hasPassed` |
| `syllabus-versions.ts` | `canActivateSyllabusVersion`, `isSyllabusVersionEditable`, `nextVersionState`, `activateVersionState`, `describeSyllabusState` |
| `attempts.ts` | `ATTEMPT_TRANSITIONS`, `canTransitionAttempt`, `isAttemptMutable`, `assertAttemptMutable`, `isOwnedBy`, `assertOwnedBy`, `canDeleteAttempt`, `timeLimitSeconds`, `isTimeExpired` |
| `readiness.ts` | `paperReadiness`, `readinessLabel`, `acceptsStudyContent` |
| `overview.ts` | `composePaperOverviews`, `activeVersionFor`, `latestConfigurationFor` |
| `attempt-service.ts` | `createAttempt`, `loadAttempt`, `startAttempt`, `saveAnswers`, `submitAttempt`, `evaluateAttempt`, `buildConfigurationSnapshot` |

## Rules

- No React import. No `next/*` import.
- Types come from `shared/types/examination.ts`. Do not redeclare them here.
- Data access goes through `services/database`. Never call Supabase here.
- A function that decides something is pure and tested without a database.
- No official Sinhala, Nepali or English examination value is written in this module. Every
  number arrives from configuration.

## Must not do

- Invent syllabus, subjects, chapters, topics or questions.
- Treat a row in the database as proof that a value is official.
- Branch on a paper with `if (paper === 'paper-1')` in shared code.
- Score an answer inside a React component.

## Tests

`tests/unit/examination/` covers papers, configuration, scoring, versions, attempts,
overview, readiness and the attempt service.
