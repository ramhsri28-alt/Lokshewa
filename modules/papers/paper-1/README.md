# Paper I Module

**Status** Structure complete, no implementation. Active from Stage 2.

Paper I is the only paper under feature development at first. This folder holds
**only what is specific to Paper I**. Shared behaviour lives in the sibling shared modules.

| Folder | Responsibility | State |
|---|---|---|
| `syllabus/` | Paper I syllabus tree, source per node | Stage 2 |
| `question-bank/` | Paper I question handling on top of the shared bank | Stage 4 |
| `mcq-practice/` | Topic drills and practice sessions | Stage 4 |
| `exam-simulation/` | Timed full-paper simulation, Paper I settings | Stage 5 |
| `notes/` | Paper I notes and revision sheets | Stage 3 |
| `pdf-intelligence/` | PDF output mapped to Paper I topics | Stage 3 |
| `study-workflows/` | Study plan and daily loop | Stage 8 |

## Rules

- May import shared modules and services.
- Must not import `paper-2` or `paper-3`.
- Must not import UI code.
- No official rule is hardcoded. Count, time and marks come from paper configuration.
- No invented syllabus content.

## What comes from shared

`question-bank`, `mcq-engine`, `omr-engine`, `notes-intelligence`, `current-affairs`,
`ai-assistant`, `progress-analytics`, `notifications`.
