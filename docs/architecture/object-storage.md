# External object storage

**State** Interface and mock adapter implemented. No production provider is approved and
none is installed. `services/storage/provider.ts` is the only surface.

## Why an interface first

Original PDFs and images are large. Keeping them in the database or in a private bucket of
the same Supabase project mixes learning data with binary files. The approved direction is
an external private object store. The vendor is **not** chosen yet, so every caller uses one
interface:

```
ObjectStorageProvider
├── upload(ref, bytes)            → { path }
├── download(ref)                 → Uint8Array
├── delete(ref)                   → void (idempotent)
└── signedAccess(ref, ttl)        → { url, expiresAt }
```

A reference is `ownerId` + `key`. The adapter builds `<ownerId>/<key>` and refuses a key with
a slash or `..`. `pathBelongsToOwner` checks the first segment. A browser request never
carries a storage key: the server checks the document row first, then issues a short link.

## Adapters today

| Adapter | Where | Usable in production |
|---|---|---|
| `none` (default) | `unconfiguredObjectStorage` | No. Every call returns `storage_unavailable`. |
| `memory` | `createMemoryObjectStorage()` | No. In-memory, lost on restart, tests only. |

Selection: `DOCUMENT_STORAGE_PROVIDER` accepts only `memory`, and only outside production.
No vendor SDK is a dependency of the project.

## What a production adapter must do

1. Read credentials from server-only environment variables. Never a `NEXT_PUBLIC_` name.
2. Map one document to one object key under the owner folder. No file name in the key.
3. Keep the bucket private. No public URL, no public-read ACL.
4. Issue a short-lived signed link (two minutes) only after the row-ownership check.
5. Return errors as `ApiResult` with `storage_unavailable`, `not_found` or `conflict`.
   Never copy a vendor error body.
6. Enforce the existing limits before the upload: 20 MB per file, 500 MB of originals per
   user, 5,000 pages per document.
7. Keep a retryable path: an upload that fails after the row insert removes the object, and
   a failed delete stops the row delete.
8. Have a fake-based unit test. No live call in a test.

The document row stays the source of truth. `documents.storage_path` holds the object
reference; `document_pages` holds extracted text, so deleting the original never destroys
the study material.

## Provider comparison (checked December 2026)

| Provider | Free allowance | Price beyond the allowance | Egress | S3 API | Notes |
|---|---|---|---|---|---|
| Cloudflare R2 | 10 GB-month storage, 1 M Class A + 10 M Class B operations a month | about $0.015/GB-month | Free | Yes | No egress bill. Signed URLs. |
| Backblaze B2 | 10 GB storage | $6.95/TB-month | Free up to 3× stored | Yes | Free transactions; good for backups. |
| Supabase Storage | 1 GB storage | Pro plan: 100 GB included, then about $0.0213/GB | 5 GB + 5 GB cached a month on Free | Partial | Same project as the database; free projects pause after a week idle. |
| Amazon S3 | 5 GB for 12 months on a new account | $0.023/GB-month for the first 50 TB | 100 GB free, then $0.09/GB | Native | Larger bill once egress starts. |
| IDrive e2 | 10 GB trial | $6/TB-month, 1 TB minimum | Free up to 3× stored | Yes | Free API calls; the 1 TB minimum is a real cost. |

Sources: [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing),
[Backblaze B2 pricing](https://www.backblaze.com/cloud-storage/pricing),
[Supabase pricing](https://supabase.com/pricing),
[AWS S3 FAQ](https://aws.amazon.com/s3/faqs/),
[IDrive e2 pricing](https://en.idrive.com/s3-storage-e2/pricing).

## Recommendation

**Cloudflare R2**, if the owner approves an external provider. Reasons:

- 10 GB free is enough for roughly 20,000 pages of the 20 MB ceiling, and this project caps
  a user at 500 MB.
- No egress charge, so a signed link costs nothing to serve.
- S3-compatible API with signature v4 and presigned links, so one adapter covers R2 and a
  later S3 or B2 move.
- A private bucket plus presigned links matches the ownership rule already in the code.

### R2 in detail (review, December 2026)

Check these figures against the pricing page before you commit money to them.

| Point | Detail |
|---|---|
| Free allowance | 10 GB-month of storage, 1 million Class A operations (writes) and 10 million Class B operations (reads) a month. |
| Upload cost | Covered by the free Class A allowance at this project's size. Beyond it, Class A operations are billed per million. Storage above 10 GB-month is about $0.015 per GB-month. |
| Download cost | No charge for the bytes. A signed download is a Class B operation, and the free allowance is 10 million a month. |
| Egress | Free. R2 does not charge for data leaving the service, so a signed link costs nothing to serve, unlike S3 (100 GB free, then about $0.09/GB). |
| API compatibility | S3-compatible with signature v4 and presigned links. One adapter can serve R2, Backblaze B2 or Amazon S3 later, so a provider move does not rewrite callers. |
| Signed access | Presigned GET link with a short expiry, issued by the server only after the document row ownership check. The bucket stays private; no public URL and no public-read ACL. |
| Security | A scoped API token limited to one bucket. Keys are server-only variables, never `NEXT_PUBLIC_`, never in the repository, never in a log. A key that leaks is revoked without touching the database. |
| Migration considerations | This is a new store: existing files stay where they are. A later copy would read each `documents.storage_path`, copy the object, then update the row in a transaction-like sequence, and keep the old copy until the new read is confirmed. No document is moved now. |

A signed link does not protect against a wrong ownership check, so the order stays: read the
document row for the signed-in user, then sign. A two-minute expiry limits a leaked link.

The 500 MB per user cap means the free 10 GB covers the first twenty users before any
charge, and the operation allowance covers far more reads than that.

Before it is used: the owner must approve the provider and create the bucket and a scoped
API token. Then add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`R2_BUCKET` as server secrets and implement `services/storage/providers/r2.ts` against the
interface above. Do not store the token in the repository.

If R2 is refused, Backblaze B2 is the second choice for the same reasons. Supabase Storage
is already in use for the current library, but it is not an external provider and it shares
the free-project pause risk.
