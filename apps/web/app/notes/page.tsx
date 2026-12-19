import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { listNotesForUser } from '@services/database/notes-repository';
import { ROUTES } from '@shared/constants/app';
import { NOTE_KIND_LABELS, NOTE_STATUS_LABELS } from '@shared/constants/library';
import { ConfigNotice } from '@/components/ui/config-notice';
import { GenerateAiNoteButton } from '@/components/notes/note-actions';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Notes' };

export default async function NotesPage() {
  let user;
  try {
    user = await requireUser(ROUTES.notes);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await listNotesForUser(supabase, user.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Notes</h1>
          <p className="mt-1 text-sm text-slate-600">
            Every note keeps its source document and page references. Generated text needs review
            before it is approved.
          </p>
        </div>
        <Link
          href={ROUTES.documents}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
        >
          Documents
        </Link>
      </div>

      {result.error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <h2 className="text-base font-semibold">The note list could not load</h2>
          <p className="mt-1">{result.error.message}</p>
        </div>
      ) : (result.data ?? []).length === 0 ? (
        <EmptyState
          title="No notes yet"
          description="Open a document to create a chapter-notes draft from extracted text, or write a note by hand."
        />
      ) : (
        <ul className="space-y-2">
          {(result.data ?? []).map((note) => (
            <li key={note.id} className="rounded-md border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`${ROUTES.notes}/${note.id}`} className="text-base font-semibold text-slate-900">
                  {note.title}
                </Link>
                <span className="rounded-full border border-slate-300 px-2 py-0.5 text-xs text-slate-600">
                  {NOTE_STATUS_LABELS[note.status]}
                </span>
              </div>
              <div className="mt-2">
                <GenerateAiNoteButton noteId={note.id} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {NOTE_KIND_LABELS[note.kind]} · {note.language.toUpperCase()} ·{' '}
                {note.generationSource === 'manual'
                  ? 'written by hand'
                  : note.generationSource === 'deterministic'
                    ? 'built from extracted text'
                    : 'AI generation pending'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
