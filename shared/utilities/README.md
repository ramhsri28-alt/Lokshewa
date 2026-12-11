# shared/utilities

**State** Empty.

Small pure helpers, used by at least two layers. No I/O, no network, no database, no
environment access.

Expected additions: date and time-zone helpers for the Nepal time zone, id generation,
percentage rounding, and text truncation for display.

Rule: a helper that needs a test to be understood is fine, but it must have that test.
A helper used by one place only stays where it is used.
