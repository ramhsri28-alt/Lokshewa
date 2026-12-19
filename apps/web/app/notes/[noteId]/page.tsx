import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { loadNoteBundle } from '@modules/notes-intelligence';
import { markNoteReviewed } from '@services/database/notes-repository';
import { getNoteStudyExtras } from '@services/database/study-extras-repository';
import { listMappingTopicOptions } from '@services/database/documents-repository';
import { ROUTES } from '@shared/constants/app';
import {
  MAPPING_STATUS_LABELS,
  NOTE_KIND_LABELS,
  NOTE_STATUS_LABELS,
} from '@shared/constants/library';
import { ActionButton } from '@/components/documents/action-buttons';
import { SyllabusMapping } from '@/components/documents/syllabus-mapping';
import { DeleteNoteButton, GenerateAiNoteButton } from '@/components/notes/note-actions';
import { NoteChat } from '@/components/notes/note-chat';
import { NoteEditor } from '@/components/notes/note-forms';
import { NoteStudyTools } from '@/components/notes/note-study-tools';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Note' };

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

export default async function NoteDetailPage({ params }: { params: Promise<{ noteId: string }> }) {
  const { noteId } = await params;

  let user;
  try {
    user = await requireUser(`${ROUTES.notes}/${noteId}`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await loadNoteBundle(supabase, user.id, noteId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">This note could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }

  const bundle = result.data!;
  const note = bundle.note;
  const sourceTextMatch = note.body.match(/\n\nSource text \(OCR\)\n([\s\S]*)$/);
  const originalSourceText =
    sourceTextMatch && sourceTextMatch[1] ? sourceTextMatch[1].trim() : null;
  const topics = await listMappingTopicOptions(supabase);
  const editable = note.status !== 'approved';
  void markNoteReviewed(supabase, user.id, noteId);
  const extrasResult = await getNoteStudyExtras(supabase, user.id, noteId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {NOTE_KIND_LABELS[note.kind]} · {NOTE_STATUS_LABELS[note.status]} ·{' '}
            {note.generationSource === 'manual'
              ? 'written by hand'
              : note.generationSource === 'deterministic'
                ? 'built from extracted text'
                : 'AI generation pending'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Last changed {formatDate(note.updatedAt)}
            {bundle.revisionOfTitle ? ` · revision of “${bundle.revisionOfTitle}”` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {bundle.documentId ? (
            <Link
              href={`${ROUTES.documents}/${bundle.documentId}`}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
            >
              Source document
            </Link>
          ) : null}
          <Link
            href={ROUTES.notes}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            All notes
          </Link>
        </div>
      </div>

      {note.status === 'generated' ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          This content was generated from extracted text. It is not verified. Read it, correct it,
          and mark it as needs review before you approve it.
        </p>
      ) : null}
      {note.generationSource === 'ai_pending' && !note.generationProvider ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          AI generation is not configured or has not run yet. This note is not AI output, and no AI
          output was simulated.
        </p>
      ) : null}
      {note.generationProvider ? (
        <p className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          This note contains AI output from {note.generationProvider}
          {note.aiModel ? ` (${note.aiModel})` : ''}. It still needs review before approval. The
          original source text is kept below.
        </p>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <NoteEditor
          noteId={note.id}
          title={note.title}
          body={note.body}
          language={note.language}
          editable={editable}
        />
      </section>

      {originalSourceText ? (
        <section className="rounded-md border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold text-slate-900">Original source text (reference)</h2>
          <p className="mt-1 text-xs text-slate-500">
            This text is kept as the reference. The chat edits only the note above.
          </p>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs text-slate-800">
            {originalSourceText}
          </pre>
        </section>
      ) : null}

      {editable ? <NoteChat noteId={note.id} /> : null}

      <NoteStudyTools noteId={note.id} initialExtras={extrasResult.data} />

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Source references</h2>
        <p className="mt-1 text-xs text-slate-500">
          Document: {bundle.documentTitle ?? 'none'}
          {bundle.chapterTitle ? ` · Chapter: ${bundle.chapterTitle}` : ''}
        </p>
        {bundle.sources.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            This note has no page reference. A note about a document needs one before it can be
            approved.
          </p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {bundle.sources.map((source) => (
              <li key={source.id} className="rounded-md bg-slate-50 p-2">
                <span className="font-medium text-slate-900">
                  Page {source.pageNumber ?? 'unknown'}
                </span>
                {source.excerpt ? (
                  <p className="mt-1 text-xs text-slate-700">{source.excerpt}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-500">
          {bundle.pageVerificationPossible
            ? 'Exact page checking against the original file is possible.'
            : 'The original file is deleted, so exact page checking is no longer possible. The stored excerpt is the record.'}
        </p>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Review</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {note.status === 'draft' || note.status === 'generated' || note.status === 'rejected' ? (
            <ActionButton
              label="Mark needs review"
              url={`/api/v1/notes/${note.id}/status`}
              body={{ status: 'needs_review' }}
            />
          ) : null}
          {note.status === 'needs_review' ? (
            <>
              <ActionButton
                label="Approve note"
                url={`/api/v1/notes/${note.id}/status`}
                body={{ status: 'approved' }}
                variant="primary"
              />
              <ActionButton
                label="Reject note"
                url={`/api/v1/notes/${note.id}/status`}
                body={{ status: 'rejected' }}
              />
            </>
          ) : null}
          {note.status === 'approved' ? (
            <>
              <ActionButton label="New revision" url={`/api/v1/notes/${note.id}/revision`} variant="primary" />
              <ActionButton
                label="Reject note"
                url={`/api/v1/notes/${note.id}/status`}
                body={{ status: 'rejected' }}
                confirmText="Reject this approved note? The body stays unchanged and it becomes editable again."
              />
            </>
          ) : null}
          <GenerateAiNoteButton noteId={note.id} />
          <DeleteNoteButton noteId={note.id} />
        </div>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Syllabus mapping (optional)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Current state: {MAPPING_STATUS_LABELS[note.syllabusMappingStatus]}
        </p>
        <div className="mt-2">
          <SyllabusMapping
            endpoint={`/api/v1/notes/${note.id}`}
            currentTopicId={note.syllabusTopicId}
            currentStatus={note.syllabusMappingStatus}
            options={topics.data ?? []}
          />
        </div>
      </section>
    </div>
  );
}
