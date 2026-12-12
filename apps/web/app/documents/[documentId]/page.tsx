import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { buildStudyPackage, loadDocumentBundle } from '@modules/notes-intelligence';
import { ROUTES } from '@shared/constants/app';
import {
  DOCUMENT_STATUS_LABELS,
  MAPPING_STATUS_LABELS,
  NOTE_KIND_LABELS,
  NOTE_STATUS_LABELS,
  SOURCE_FORMAT_LABELS,
} from '@shared/constants/library';
import { ActionButton } from '@/components/documents/action-buttons';
import { CreateChapterForm, CreateSectionForm, EditChapterForm } from '@/components/documents/chapter-forms';
import { PageEditor } from '@/components/documents/page-editor';
import { SyllabusMapping } from '@/components/documents/syllabus-mapping';
import { NoteCreateForm } from '@/components/notes/note-forms';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Document' };

function formatDate(value: string | null): string {
  if (!value) return 'Not recorded';
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;

  let user;
  try {
    user = await requireUser(`${ROUTES.documents}/${documentId}`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await loadDocumentBundle(supabase, user.id, documentId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">This document could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }

  const bundle = result.data!;
  const document = bundle.document;
  const failedPages = bundle.pages.filter((page) => page.status === 'failed');
  const notesByChapter = new Map<string, typeof bundle.notes>();
  for (const note of bundle.notes) {
    const key = note.chapterId ?? '';
    notesByChapter.set(key, [...(notesByChapter.get(key) ?? []), note]);
  }
  const unassignedNotes = notesByChapter.get('') ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{document.title}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {SOURCE_FORMAT_LABELS[document.sourceFormat]} · {document.originalFilename} ·{' '}
            {document.pageCount === null ? 'page count unknown' : `${document.pageCount} page(s)`} ·
            uploaded {formatDate(document.createdAt)}
          </p>
          {document.description ? (
            <p className="mt-1 text-sm text-slate-700">{document.description}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ROUTES.documents}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            All documents
          </Link>
          <Link
            href={ROUTES.notes}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Notes
          </Link>
        </div>
      </div>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Processing</h2>
          <span className="rounded-full border border-slate-300 px-2 py-0.5 text-xs text-slate-600">
            {DOCUMENT_STATUS_LABELS[document.status]}
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-slate-700" style={{ width: `${document.progressPercent}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-600">
          {document.pagesProcessed}
          {document.pagesTotal === null ? '' : ` / ${document.pagesTotal}`} page(s) extracted ·{' '}
          {document.progressPercent}%
        </p>
        {document.errorMessage ? (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
            {document.errorMessage}
          </p>
        ) : null}
        <p className="mt-2 text-xs text-slate-500">{bundle.ocr.message}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton
            label="Process document"
            url={`/api/v1/documents/${document.id}/process`}
            body={{}}
            variant="primary"
          />
          <ActionButton
            label={`Retry failed pages (${failedPages.length})`}
            url={`/api/v1/documents/${document.id}/process`}
            body={{ retryFailedOnly: true }}
          />
          <ActionButton label="Suggest chapters" url={`/api/v1/documents/${document.id}/chapters/suggest`} />
          {document.storagePath ? (
            <a
              href={`/api/v1/documents/${document.id}/file`}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 no-underline"
            >
              Open original file
            </a>
          ) : null}
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Processing reads pages in sections of ten. A page with no text layer needs OCR, and stays
          failed until an OCR service is configured. No text is guessed.
        </p>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Original file and retention</h2>
        <p className="mt-1 text-sm text-slate-700">
          {document.originalDeletedAt
            ? `The original file was deleted on ${formatDate(document.originalDeletedAt)}. Extracted text and notes are kept. Exact page checking against the original is no longer possible. Deleted files cannot be recovered.`
            : 'The original file is kept in private storage until you delete it. Extracted text and notes stay if you delete it.'}
        </p>
        {document.storagePath ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton
              label="Delete original file"
              url={`/api/v1/documents/${document.id}?scope=original`}
              method="DELETE"
              confirmText="Delete the original file? Extracted text, chapters and notes stay. Exact page checking will no longer be possible, and the file cannot be recovered."
            />
            <ActionButton
              label="Delete document and all its content"
              url={`/api/v1/documents/${document.id}`}
              method="DELETE"
              variant="danger"
              confirmText="Delete this document, its pages, chapters, sections and notes? This cannot be undone."
            />
          </div>
        ) : null}
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Syllabus mapping (optional)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Current state: {MAPPING_STATUS_LABELS[document.syllabusMappingStatus]}
        </p>
        <div className="mt-2">
          <SyllabusMapping
            endpoint={`/api/v1/documents/${document.id}`}
            currentTopicId={document.syllabusTopicId}
            currentStatus={document.syllabusMappingStatus}
            options={bundle.mappingTopics}
          />
        </div>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Chapters</h2>
        <p className="mt-1 text-xs text-slate-500">
          A detected chapter stays a suggestion until you confirm it. Chapters are page ranges, not
          invented titles.
        </p>

        {bundle.chapters.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No chapter exists yet. Add one by hand, or use the detected headings.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {bundle.chapters.map((chapter) => {
              const sections = bundle.chapterSections.filter(
                (section) => section.chapterId === chapter.id,
              );
              const chapterNotes = notesByChapter.get(chapter.id) ?? [];
              const studyPackage = buildStudyPackage(document.id, chapter, chapterNotes);

              return (
                <li key={chapter.id} className="rounded-md border border-slate-200 p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{chapter.title}</h3>
                    <span className="text-xs text-slate-500">
                      Pages {chapter.pageStart}-{chapter.pageEnd} · {chapter.origin} ·{' '}
                      {chapter.status}
                    </span>
                  </div>

                  <EditChapterForm
                    documentId={document.id}
                    chapterId={chapter.id}
                    title={chapter.title}
                    pageStart={chapter.pageStart}
                    pageEnd={chapter.pageEnd}
                  />

                  <div className="mt-2 flex flex-wrap gap-2">
                    {chapter.status === 'suggested' ? (
                      <ActionButton
                        label="Confirm chapter"
                        url={`/api/v1/documents/${document.id}/chapters/${chapter.id}`}
                        method="PATCH"
                        body={{ status: 'confirmed' }}
                      />
                    ) : null}
                    <ActionButton
                      label="Create chapter-notes draft"
                      url={`/api/v1/documents/${document.id}/chapters/${chapter.id}/notes`}
                    />
                    <ActionButton
                      label="Delete chapter"
                      url={`/api/v1/documents/${document.id}/chapters/${chapter.id}`}
                      method="DELETE"
                      variant="danger"
                      confirmText="Delete this chapter? Its sections go too. Notes stay, without the chapter link."
                    />
                  </div>

                  <p className="mt-2 text-xs text-slate-600">
                    {MAPPING_STATUS_LABELS[chapter.syllabusMappingStatus]}
                  </p>
                  <div className="mt-1">
                    <SyllabusMapping
                      endpoint={`/api/v1/documents/${document.id}/chapters/${chapter.id}`}
                      currentTopicId={chapter.syllabusTopicId}
                      currentStatus={chapter.syllabusMappingStatus}
                      options={bundle.mappingTopics}
                    />
                  </div>

                  {sections.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-slate-700">
                      {sections.map((section) => (
                        <li key={section.id} className="flex flex-wrap items-center gap-2">
                          <span>
                            {section.title} (pages {section.pageStart}-{section.pageEnd})
                          </span>
                          <ActionButton
                            label="Delete section"
                            url={`/api/v1/documents/${document.id}/sections/${section.id}`}
                            method="DELETE"
                            variant="danger"
                            confirmText="Delete this section?"
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <CreateSectionForm
                    documentId={document.id}
                    chapterId={chapter.id}
                    chapterStart={chapter.pageStart}
                    chapterEnd={chapter.pageEnd}
                  />

                  <div className="mt-3 rounded-md bg-slate-50 p-2">
                    <p className="text-xs font-medium text-slate-700">Study package parts</p>
                    <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                      {studyPackage.items.map((item) => (
                        <li key={item.kind}>
                          {NOTE_KIND_LABELS[item.kind]}:{' '}
                          {item.noteId ? (
                            <Link href={`${ROUTES.notes}/${item.noteId}`} className="underline">
                              {NOTE_STATUS_LABELS[item.status as keyof typeof NOTE_STATUS_LABELS] ??
                                item.status}
                            </Link>
                          ) : (
                            <span>
                              missing
                              {item.generationMode === 'ai_required' ? ' · needs an AI provider' : ''}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <CreateChapterForm documentId={document.id} />
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Notes</h2>
        {bundle.notes.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">
            No note exists for this document yet. Write one by hand, or create a chapter-notes
            draft from extracted text.
          </p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {bundle.notes.map((note) => (
              <li key={note.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`${ROUTES.notes}/${note.id}`} className="text-slate-900">
                  {note.title}
                </Link>
                <span className="text-xs text-slate-500">
                  {NOTE_KIND_LABELS[note.kind]} · {NOTE_STATUS_LABELS[note.status]}
                </span>
              </li>
            ))}
          </ul>
        )}

        <NoteCreateForm documentId={document.id} />
        {unassignedNotes.length > 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            {unassignedNotes.length} note(s) are not linked to a chapter.
          </p>
        ) : null}
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Pages</h2>
        <p className="mt-1 text-xs text-slate-500">
          Extracted text per page. A page reference never changes, even when you correct the text.
        </p>
        {bundle.pages.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No page has been processed yet. Use “Process document”.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {bundle.pages.map((page) => (
              <li key={page.id} className="rounded-md border border-slate-200 p-3" id={`page-${page.pageNumber}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-medium text-slate-900">Page {page.pageNumber}</h3>
                  <span className="text-xs text-slate-500">
                    {page.extractionMethod} · {page.status}
                    {page.confidence === null ? '' : ` · confidence ${page.confidence}`}
                    {page.needsReview ? ' · needs review' : ''}
                  </span>
                </div>
                {page.errorMessage ? (
                  <p className="mt-1 text-xs text-amber-900">{page.errorMessage}</p>
                ) : null}
                <PageEditor
                  documentId={document.id}
                  pageNumber={page.pageNumber}
                  text={page.textContent}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
