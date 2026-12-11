# omr-engine (shared)

**State** Empty. Planned for Stage 5.

## Responsibility

Read a filled OMR sheet image and produce marks with a confidence value.

## Planned inputs

- A sheet image from `services/storage`.
- A sheet layout: bubbles per row, row count, corner markers.

## Planned outputs

- Per-question marks: `A B C D`, blank, or `low_confidence`.
- A confidence value and a list of doubtful rows for manual correction.

## Must not do

- Guess a mark when confidence is low. Flag it.
- Decide the paper's marking scheme. That belongs to `mcq-engine`.
- Require a paid vision service without approval.
- Read the database.

## Risk

OMR accuracy depends on scan quality and lighting. Stage 5 must include a manual
correction path and a fixture set of known sheets.
