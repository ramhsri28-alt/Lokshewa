# services/storage

**State** Implemented. One private Supabase Storage bucket, reached only from here.

## Responsibility

Store an uploaded original file, return it to the pipeline, link it for a short time, and
remove it when the user deletes it.

## Surface

`services/storage/document-storage.ts`

- `upload(path, bytes, contentType)` — private object, no overwrite.
- `download(path)` — a fresh copy of the bytes.
- `remove(path)` — used by original-file deletion and document deletion.
- `signedUrl(path)` — a two-minute link, issued only after the caller checked ownership.
- `isSafeStoragePath`, `pathBelongsToUser` — `<userId>/<documentId>.<ext>` only.

## Rules

- Private bucket only. No public URL.
- The bucket policy compares the first path segment with `auth.uid()`.
- A child path is built from UUIDs, never from a file name.
- The row is the source of truth: if the insert fails after an upload, the object is removed.
- A storage failure stops a delete, so the row and the bucket cannot disagree.
- Free-tier storage is small: 20 MB per file, 500 MB of originals per user, enforced before
  the upload.
