# services/storage

**State** Empty. Planned for Stage 3.

## Responsibility

File upload, retrieval, signed links and retention for study material.

## Planned surface

- `upload(file, meta)` — validates type and size, returns a key.
- `getSignedUrl(key, ttl)` — short-lived link for a private file.
- `delete(key)` — used by the retention rule and by user data deletion.
- `listByUser()`.

## Must not do

- Serve a public URL for a private document.
- Skip type and size checks on the server.
- Store files in the database.
- Keep an uploaded file after its retention window without a reason.

## Rules

- Private buckets only.
- Retention is decided in Stage 3 (open question Q12) and enforced here.
- A file belongs to one user. A signed link is issued only after an ownership check.
- Free-tier storage is small: keep originals only while they are useful.
