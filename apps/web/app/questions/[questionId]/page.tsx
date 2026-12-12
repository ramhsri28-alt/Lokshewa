import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import {
  detectAmbiguity,
  getQuestionDetail,
  validateQuestionSignals,
} from '@modules/question-bank';
import { listDocuments } from '@modules/notes-intelligence';
import { listPapers, listSyllabusTree } from '@services/database/examination-repository';
import { ROUTES } from '@shared/constants/app';
import { PAPER_LABELS } from '@shared/constants/examination';
import {
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_MAPPING_LABELS,
  QUESTION_REVIEW_ACTIONS,
  QUESTION_STATUS_LABELS,
} from '@shared/constants/question-bank';
import type { QuestionReviewAction, QuestionSourceVerification } from '@shared/types/question-bank';
import { QuestionActions } from '@/components/questions/question-actions';
import { QuestionForm } from '@/components/questions/question-form';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Question' };

const REVIEW_LABELS: Record<QuestionReviewAction, string> = {
  submitted: 'Sent to review',
  approved: 'Approved',
  rejected: 'Rejected',
  returned: 'Returned to draft',
  archived: 'Archived',
  restored: 'Restored',
  revised: 'Revised',
};

const VERIFICATION_LABELS: Record<QuestionSourceVerification, string> = {
  unverified: 'Not checked against the page',
  page_checked: 'Checked against the page',
  original_deleted: 'Original file deleted: direct check not possible',
  not_applicable: 'No file to check',
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

export default async function QuestionDetailPage({
  params,
}: {
  params: Promise<{ questionId: string }>;
}) {
  const { questionId } = await params;

  let user;
  try {
    user = await requireUser(`${ROUTES.questions}/${questionId}`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await getQuestionDetail(supabase, user.id, questionId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">This question could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }

  const detail = result.data!;
  const question = detail.question;
  const [papers, tree, documents] = await Promise.all([
    listPapers(supabase),
    listSyllabusTree(supabase),
    listDocuments(supabase, user.id),
  ]);

  const paperRows = papers.data ?? [];
  const paper = paperRows.find((row) => row.id === question.paperId);
  const validation = validateQuestionSignals({
    origin: question.origin,
    correctCount: detail.correctPositions.length,
    optionCount: detail.options.length,
    stemLength: question.stem.trim().length,
    explanationLength: question.explanation?.trim().length ?? 0,
    sourceCount: detail.sources.length,
    sourceHasPage: detail.sources.some((source) => source.pageNumber !== null),
    sourceExcerptLength: Math.max(
      0,
      ...detail.sources.map((source) => source.excerpt?.length ?? 0),
    ),
    extractionNeedsReview: false,
    extractionConfidence: null,
    duplicateSimilarity: 0,
    ambiguityFlags: detectAmbiguity(detail.options.map((option) => option.text)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {paper ? PAPER_LABELS[paper.code] : 'Paper not found'} ·{' '}
            {QUESTION_STATUS_LABELS[question.status]} ·{' '}
            {QUESTION_DIFFICULTY_LABELS[question.difficulty]} · v{question.currentVersion} ·{' '}
            {question.origin === 'generated' ? 'generated' : 'written by hand'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Question</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ROUTES.questions}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Question bank
          </Link>
          <Link
            href={ROUTES.practice}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Practice
          </Link>
        </div>
      </div>

      <section className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">State</h2>
          <QuestionActions questionId={question.id} status={question.status} />
        </div>
        <p className="text-sm text-slate-600">
          {QUESTION_MAPPING_LABELS[question.syllabusMappingStatus]}
          {question.approvedAt ? ` · approved ${formatDate(question.approvedAt)}` : ''}
          {question.archivedAt ? ` · archived ${formatDate(question.archivedAt)}` : ''}
        </p>
        {detail.sources.length === 0 ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            This question has no source reference. It is unsourced. It can still be approved, but
            its origin cannot be shown.
          </p>
        ) : null}
        {detail.sources.length > 0 && !detail.pageVerificationPossible ? (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
            The original file of the linked document was deleted. The source metadata is kept, but
            the page cannot be checked directly any more.
          </p>
        ) : null}
        {detail.sources.length > 0 && detail.pageVerificationPossible ? (
          <p className="text-xs text-slate-500">
            Linked document: {detail.documentTitle ?? 'untitled'}. Page numbers can be checked
            against the stored file.
          </p>
        ) : null}
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Validation advice</h2>
        <p className="mt-1 text-sm text-slate-600">
          Decision: {validation.decision === 'auto_approve' ? 'all signals pass' : validation.decision}
          {' · '}
          confidence {Math.round(validation.confidence * 100)}%. This is advice, not an approval.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
          {validation.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Current wording</h2>
        <p className="text-sm text-slate-900">{question.stem}</p>
        <ol className="mt-2 space-y-1 text-sm">
          {detail.options.map((option) => (
            <li
              key={option.id}
              className={option.isCorrect ? 'font-medium text-emerald-800' : 'text-slate-700'}
            >
              {option.position}. {option.text} {option.isCorrect ? '— correct answer' : ''}
            </li>
          ))}
        </ol>
        {question.explanation ? (
          <p className="mt-2 text-sm text-slate-600">Explanation: {question.explanation}</p>
        ) : (
          <p className="mt-2 text-xs text-slate-500">No explanation recorded.</p>
        )}
        {detail.tags.length > 0 ? (
          <p className="text-xs text-slate-500">Tags: {detail.tags.join(', ')}</p>
        ) : null}
      </section>

      <section className="space-y-2 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Sources</h2>
        {detail.sources.length === 0 ? (
          <p className="text-sm text-amber-700">No source recorded.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {detail.sources.map((source) => (
              <li key={source.id} className="rounded-md border border-slate-200 p-2">
                <p className="text-slate-900">
                  {source.sourceType === 'document'
                    ? `Document page ${source.pageNumber ?? '—'}${
                        source.pageEnd ? `–${source.pageEnd}` : ''
                      }`
                    : source.sourceType === 'manual'
                      ? 'Manual reference'
                      : 'Other reference'}
                </p>
                <p className="text-xs text-slate-500">
                  {VERIFICATION_LABELS[source.verificationStatus]}
                </p>
                {source.excerpt ? (
                  <p className="mt-1 text-xs text-slate-600">{source.excerpt}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Version history</h2>
        <ul className="space-y-1 text-sm">
          {detail.versions.map((version) => (
            <li key={version.id} className="text-slate-700">
              v{version.versionNumber} · {formatDate(version.createdAt)} ·{' '}
              {version.changeNote ?? 'No note'}
            </li>
          ))}
        </ul>
        {detail.reviews.length > 0 ? (
          <>
            <h3 className="pt-2 text-sm font-semibold text-slate-900">Review history</h3>
            <ul className="space-y-1 text-xs text-slate-600">
              {detail.reviews.map((review) => (
                <li key={review.id}>
                  {formatDate(review.createdAt)} ·{' '}
                  {QUESTION_REVIEW_ACTIONS.includes(review.action)
                    ? REVIEW_LABELS[review.action]
                    : review.action}
                  {review.reason ? ` · ${review.reason}` : ''}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      {question.status === 'archived' ? (
        <p className="rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
          An archived question is read-only. Restore it to draft to edit it. Past attempts keep the
          exact version they used.
        </p>
      ) : (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Edit</h2>
          <p className="text-sm text-slate-600">
            Saving a change creates a new version. If this question is approved, the edit sends it
            back to review. Old results keep the version they used.
          </p>
          <QuestionForm
            mode="edit"
            questionId={question.id}
            papers={paperRows.map((row) => ({ id: row.id, label: PAPER_LABELS[row.code] }))}
            syllabus={tree.data ?? []}
            documents={(documents.data?.documents ?? []).map((document) => ({
              id: document.id,
              label: document.title,
            }))}
            initial={detail}
          />
        </section>
      )}
    </div>
  );
}
