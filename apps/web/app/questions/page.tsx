import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { listQuestionsForUser, questionStats } from '@modules/question-bank';
import { listPapers, listSyllabusTree } from '@services/database/examination-repository';
import { ROUTES } from '@shared/constants/app';
import {
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_MAPPING_LABELS,
  QUESTION_STATUS_LABELS,
  QUESTION_STATUSES,
} from '@shared/constants/question-bank';
import type { QuestionStatus } from '@shared/types/question-bank';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Question bank' };

const STATUS_FILTERS: readonly { value: string; label: string }[] = [
  { value: '', label: 'All' },
  ...QUESTION_STATUSES.map((status) => ({ value: status, label: QUESTION_STATUS_LABELS[status] })),
];

export default async function QuestionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; search?: string; paperId?: string; unmapped?: string }>;
}) {
  let user;
  try {
    user = await requireUser(ROUTES.questions);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const query = await searchParams;
  const supabase = await createServerSupabaseClient();
  const [questions, papers, tree] = await Promise.all([
    listQuestionsForUser(supabase, user.id, {}),
    listPapers(supabase),
    listSyllabusTree(supabase),
  ]);

  const loadError = questions.error ?? papers.error ?? tree.error;
  if (loadError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">The question bank could not load</h1>
        <p className="mt-1">{loadError.message}</p>
        <p className="mt-2 text-xs">The question-bank migration may not be applied yet.</p>
      </div>
    );
  }

  const all = questions.data?.questions ?? [];
  const tags = questions.data?.tags ?? {};
  const stats = questionStats(all);
  const paperNames = new Map((papers.data ?? []).map((paper) => [paper.id, paper.name]));
  const topicTitles = new Map<string, string>();
  for (const subject of tree.data ?? []) {
    for (const chapter of subject.chapters) {
      for (const topic of chapter.topics) {
        topicTitles.set(topic.id, `${subject.title} › ${chapter.title} › ${topic.title}`);
      }
    }
  }

  const statusFilter = (query.status ?? '') as QuestionStatus | '';
  const search = (query.search ?? '').trim().toLowerCase();
  const filtered = all.filter((question) => {
    if (statusFilter && question.status !== statusFilter) return false;
    if (query.paperId && question.paperId !== query.paperId) return false;
    if (query.unmapped === 'true' && question.syllabusMappingStatus !== 'unmapped') return false;
    if (search) {
      const haystack = `${question.stem} ${question.explanation ?? ''}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Question bank</h1>
          <p className="mt-1 text-sm text-slate-600">
            Single-answer MCQ questions for Paper I. Only approved questions can be used in practice
            or a simulation. Most questions can stay unmapped to a syllabus topic.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/questions/new"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white no-underline"
          >
            New question
          </Link>
          <Link
            href="/questions/review"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Review queue ({stats.byStatus.needs_review})
          </Link>
          <Link
            href={ROUTES.practice}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Practice
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total', value: stats.total },
          { label: 'Approved', value: stats.byStatus.approved },
          { label: 'Needs review', value: stats.byStatus.needs_review },
          { label: 'Unmapped', value: stats.unmapped },
        ].map((item) => (
          <div key={item.label} className="rounded-md border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className="text-xl font-semibold text-slate-900">{item.value}</p>
          </div>
        ))}
      </section>

      <section className="flex flex-wrap items-center gap-2 text-sm">
        {STATUS_FILTERS.map((filter) => (
          <Link
            key={filter.value || 'all'}
            href={`/questions${filter.value ? `?status=${filter.value}` : ''}`}
            className={`rounded-md border px-3 py-1 no-underline ${
              statusFilter === filter.value
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-800'
            }`}
          >
            {filter.label}
          </Link>
        ))}
        <Link
          href="/questions?unmapped=true"
          className="rounded-md border border-slate-300 bg-white px-3 py-1 text-slate-800 no-underline"
        >
          Unmapped only
        </Link>
        <form action="/questions" className="flex gap-2">
          <input
            type="search"
            name="search"
            defaultValue={query.search ?? ''}
            placeholder="Search wording"
            className="rounded-md border border-slate-300 px-3 py-1 text-sm"
          />
          <button
            type="submit"
            className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm font-medium text-slate-900"
          >
            Search
          </button>
        </form>
      </section>

      {filtered.length === 0 ? (
        <EmptyState
          title={all.length === 0 ? 'No questions yet' : 'No question matches this filter'}
          description={
            all.length === 0
              ? 'Write a question by hand. AI generation needs a provider, and none is configured.'
              : 'Clear the filter or change the search text.'
          }
        />
      ) : (
        <ul className="space-y-2">
          {filtered.map((question) => (
            <li key={question.id} className="rounded-md border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/questions/${question.id}`}
                    className="font-medium text-slate-900 underline-offset-2 hover:underline"
                  >
                    {question.stem.length > 160 ? `${question.stem.slice(0, 160)}…` : question.stem}
                  </Link>
                  <p className="mt-1 text-xs text-slate-500">
                    {paperNames.get(question.paperId) ?? 'Paper not found'} ·{' '}
                    {QUESTION_STATUS_LABELS[question.status]} ·{' '}
                    {QUESTION_DIFFICULTY_LABELS[question.difficulty]} · v
                    {question.currentVersion} · {QUESTION_MAPPING_LABELS[question.syllabusMappingStatus]}
                    {question.topicId
                      ? ` (${topicTitles.get(question.topicId) ?? 'topic'})`
                      : ''}
                  </p>
                  <p className="mt-1 text-xs">
                    {question.sourceDocumentId ? (
                      <span className="text-slate-600">Source recorded</span>
                    ) : (
                      <span className="text-amber-700">No source — unsourced</span>
                    )}
                    {tags[question.id] && tags[question.id]!.length > 0
                      ? ` · tags: ${tags[question.id]!.join(', ')}`
                      : ''}
                  </p>
                </div>
                <Link
                  href={`/questions/${question.id}`}
                  className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-900 no-underline"
                >
                  Open
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
