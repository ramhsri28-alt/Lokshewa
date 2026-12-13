# services/storage

**State** Two layers exist. The current library stores originals in one private Supabase
bucket (`document-storage.ts`). The approved direction is an external provider, so a
provider-independent interface and a mock adapter exist (`provider.ts`). No external vendor
is installed.

## Responsibility

Store an uploaded original file, return it to the pipeline, link it for a short time, and
remove it when the user deletes it.

## Surface

`services/storage/document-storage.ts` (in use)

- `upload(path, bytes, contentType)` — private object, no overwrite.
- `download(path)` — a fresh copy of the bytes.
- `remove(path)` — used by original-file deletion and document deletion.
- `signedUrl(path)` — a two-minute link, issued only after the caller checked ownership.
- `isSafeStoragePath`, `pathBelongsToUser` — `<userId>/<documentId>.<ext>` only.

`services/storage/provider.ts` (Stage 5, prepared, not wired to a vendor)

- `ObjectStorageProvider` — `upload`, `download`, `delete`, `signedAccess`.
- `objectPath(ownerId, key)` — builds `<ownerId>/<key>`; refuses a slash or `..`.
- `pathBelongsToOwner(path, ownerId)` — first-segment owner check.
- `createMemoryObjectStorage()` — in-memory test adapter.
- `unconfiguredObjectStorage` — the honest default; every call returns
  `storage_unavailable`.
- `createObjectStorageFromEnv()` — accepts `memory` only outside production.

## Rules

- Private storage only. No public URL.
- A child path is built from UUIDs, never from a file name.
- The row is the source of truth: if the insert fails after an upload, the object is removed.
- A storage failure stops a delete, so the row and the store cannot disagree.
- 20 MB per file, 500 MB of originals per user, 5,000 pages, checked before the upload.
- A production adapter is added only after the provider is approved. See
  [docs/architecture/object-storage.md](../../docs/architecture/object-storage.md) for the
  comparison and the recommendation.
