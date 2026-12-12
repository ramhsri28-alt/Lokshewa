import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { listDocuments } from '@modules/notes-intelligence';
import { listPapers, listSyllabusTree } from '@services/database/examination-repository';
import { ROUTES } from '@shared/constants/app';
import { PAPER_LABELS } from '@shared/constants/examination';
import { QuestionForm } from '@/components/questions/question-form';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'New question' };

export default async function NewQuestionPage() {
  let user;
  try {
    user = await requireUser(`${ROUTES.questions}/new`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [papers, tree, documents] = await Promise.all([
    listPapers(supabase),
    listSyllabusTree(supabase),
    listDocuments(supabase, user.id),
  ]);

  const loadError = papers.error ?? tree.error ?? documents.error;
  if (loadError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">The editor could not load</h1>
        <p className="mt-1">{loadError.message}</p>
      </div>
    );
  }

  const paperRows = papers.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">New question</h1>
          <p className="mt-1 text-sm text-slate-600">
            A new question starts as a draft. Approve it before it can be used in practice.
          </p>
        </div>
        <Link
          href={ROUTES.questions}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
        >
          Question bank
        </Link>
      </div>

      {paperRows.length === 0 ? (
        <EmptyState
          title="No paper exists"
          description="The examination structure migration has not been applied, so a question has no paper to belong to."
        />
      ) : (
        <QuestionForm
          mode="create"
          papers={paperRows.map((paper) => ({ id: paper.id, label: PAPER_LABELS[paper.code] }))}
          syllabus={tree.data ?? []}
          documents={(documents.data?.documents ?? []).map((document) => ({
            id: document.id,
            label: document.title,
          }))}
        />
      )}
    </div>
  );
}
