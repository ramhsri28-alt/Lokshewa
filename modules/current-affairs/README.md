# current-affairs (shared)

**State** Empty. Planned for Stage 7.

## Responsibility

A dated, tagged stream of current affairs, tied to syllabus topics, with a review window.

## Planned inputs

- Items collected by a scheduled job in `services/background-jobs`.
- A topic tree from the active paper module.

## Planned outputs

- Items with a date, source link, a short summary and topic tags.
- A daily and a weekly review list.
- A stale-data flag when collection has not run.

## Must not do

- Store full copyrighted articles. Keep the link and a short summary.
- Present an unverified claim as fact.
- Read from a paywalled source.
- Run its own scheduler. Use `background-jobs`.

## Source rule

Every item needs a source link and a collected date.
