import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { loadPrintedOverview } from '@modules/omr/printed-service';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PrintedWorkspace } from '@/components/omr/printed-workspace';

export const metadata: Metadata = { title: 'Printed OMR' };

export default async function PrintedPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  let user;
  try {
    user = await requireUser(`/omr/printed/${attemptId}`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }
  const supabase = await createServerSupabaseClient();
  const result = await loadPrintedOverview(supabase, user.id, attemptId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">Printed OMR could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }
  const data = result.data!;
  if (data.attempt.status === 'abandoned') {
    return <div className="rounded-md border border-slate-300 bg-slate-50 p-4 text-sm">This attempt is closed.</div>;
  }
  void redirect;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Printed OMR</h1>
          <p className="mt-1 text-sm text-slate-600">
            Attempt {attemptId} · {data.rows.length} questions from the frozen attempt configuration.
          </p>
        </div>
        <Link className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900" href={`/omr/digital/${attemptId}`}>
          Answer on screen instead
        </Link>
      </div>
      <PrintedWorkspace initial={data} attemptId={attemptId} />
    </div>
  );
}
