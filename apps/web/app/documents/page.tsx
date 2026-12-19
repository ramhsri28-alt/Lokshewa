import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { listDocuments } from '@modules/notes-intelligence';
import { listNotesForUser } from '@services/database/notes-repository';
import { ROUTES } from '@shared/constants/app';
import {
  DOCUMENT_STATUS_LABELS,
  LIBRARY_LIMITS,
  SOURCE_FORMAT_LABELS,
} from '@shared/constants/library';
import { UploadForm } from '@/components/documents/upload-form';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Documents' };

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function DocumentsPage() {
  let user;
  try {
    user = await requireUser(ROUTES.documents);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await listDocuments(supabase, user.id);
  const notesResult = await listNotesForUser(supabase, user.id);
  const notesByDocument = new Map<string, { title: string; status: string }[]>();
  for (const note of notesResult.data ?? []) {
    if (!note.documentId) continue;
    const list = notesByDocument.get(note.documentId) ?? [];
    list.push({ title: note.title, status: note.status });
    notesByDocument.set(note.documentId, list);
  }

  if (result.error) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">The document list could not load</h1>
        <p className="mt-1">{result.error.message}</p>
        <p className="mt-2 text-xs">
          The document migration may not be applied to this database yet.
        </p>
      </div>
    );
  }

  const { documents, storage } = result.data!;
  const quotaUsed = Math.min(
    100,
    Math.round((storage.originalBytes / Math.max(1, storage.quotaBytes)) * 100),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Documents</h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload study material. The app extracts text page by page, keeps every page number, and
            lets you build chapters and notes. No syllabus mapping is required.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={ROUTES.notes}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Notes
          </Link>
          <Link
            href={ROUTES.dashboard}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Dashboard
          </Link>
        </div>
      </div>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Upload</h2>
        <p className="mt-1 text-xs text-slate-500">
          PDF, PNG, JPEG and TXT. Maximum {Math.floor(LIBRARY_LIMITS.fileSizeMaxBytes / (1024 * 1024))} MB per
          file. Originals are kept until you delete them.
        </p>
        <div className="mt-3">
          <UploadForm />
        </div>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Storage of original files</h2>
        <p className="mt-1 text-sm text-slate-700">
          {formatMb(storage.originalBytes)} of {formatMb(storage.quotaBytes)} used by{' '}
          {storage.originalFileCount} original file(s).
        </p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-slate-700" style={{ width: `${quotaUsed}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Extracted text and notes do not use this quota. Deleting an original file keeps them.
        </p>
      </section>

      <section className="space-y-3">
        {documents.length === 0 ? (
          <EmptyState
            title="No documents yet"
            description="Upload a PDF, an image or a text file. No syllabus or study content is created for you."
          />
        ) : (
          documents.map((document) => (
            <article key={document.id} className="rounded-md border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link
                  href={`${ROUTES.documents}/${document.id}`}
                  className="text-base font-semibold text-slate-900"
                >
                  {document.title}
                </Link>
                <span className="rounded-full border border-slate-300 px-2 py-0.5 text-xs text-slate-600">
                  {DOCUMENT_STATUS_LABELS[document.status]}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {SOURCE_FORMAT_LABELS[document.sourceFormat]} ·{' '}
                {document.pageCount === null ? 'page count unknown' : `${document.pageCount} page(s)`} ·{' '}
                {formatMb(document.fileSizeBytes)}
                {document.originalDeletedAt ? ' · original file deleted' : ''}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-slate-700" style={{ width: `${document.progressPercent}%` }} />
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {document.pagesProcessed}
                {document.pagesTotal === null ? '' : ` / ${document.pagesTotal}`} page(s) extracted ·{' '}
                {document.progressPercent}%
                {document.errorMessage ? ` · ${document.errorMessage}` : ''}
              </p>
              {(notesByDocument.get(document.id) ?? []).length > 0 ? (
                <p className="mt-1 text-xs font-medium text-emerald-700">
                  Saved to notes:{' '}
                  {(notesByDocument.get(document.id) ?? []).map((note) => note.title).join(', ')}
                </p>
              ) : null}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
