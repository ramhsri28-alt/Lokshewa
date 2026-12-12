import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { practiceOverview } from '@modules/question-bank/practice-service';
import { ROUTES } from '@shared/constants/app';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'OMR examination' };

export default async function OmrHomePage() {
  let user;
  try {
    user = await requireUser(ROUTES.examination);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }
  const supabase = await createServerSupabaseClient();
  const result = await practiceOverview(supabase, user.id);
  if (result.error) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">OMR could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }
  const overview = result.data!;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">OMR examination</h1>
        <p className="mt-1 text-sm text-slate-600">
          Digital OMR uses the same questions, timer and scoring as the test screen. Printed OMR
          prints a sheet, reads a scan of it, and lets you correct uncertain marks before the
          result is graded.
        </p>
      </div>
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Start a digital attempt</h2>
        {overview.papers.length === 0 ? (
          <EmptyState title="No paper is ready" description="No approved question is available yet." />
        ) : (
          <ul className="space-y-2">
            {overview.papers.filter((paper) => paper.simulationReady).map((paper) => (
              <li key={paper.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                <span className="font-medium text-slate-900">{paper.name}</span>
                <span className="text-slate-600"> · {paper.approvedQuestions} approved questions</span>
                <span className="mt-2 block">
                  <Link className="font-medium text-slate-900 underline" href={`/omr/digital?paperId=${paper.id}`}>
                    Start digital OMR
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-md border border-slate-200 bg-white p-4 text-sm">
        <h2 className="font-semibold text-slate-900">Printed OMR</h2>
        <p className="mt-1 text-slate-600">
          Start a digital attempt first. From that attempt page you can download the printable
          sheet, upload a scan, review uncertain marks and evaluate the result.
        </p>
        <p className="mt-2">
          <Link className="font-medium text-slate-900 underline" href={ROUTES.examination}>
            Examination home
          </Link>
        </p>
      </section>
    </div>
  );
}
