import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { loadPracticeAttempt } from '@modules/question-bank';
import { ROUTES } from '@shared/constants/app';
import { PracticeRunner } from '@/components/practice/practice-runner';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Practice attempt' };

export default async function PracticeAttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;

  let user;
  try {
    user = await requireUser(`${ROUTES.practice}/${attemptId}`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await loadPracticeAttempt(supabase, user.id, attemptId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">This attempt could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }

  const view = result.data!;
  if (view.attempt.status === 'submitted' || view.attempt.status === 'evaluated') {
    redirect(`${ROUTES.practice}/${attemptId}/result`);
  }
  if (view.attempt.status === 'abandoned') {
    return (
      <div className="rounded-md border border-slate-300 bg-slate-50 p-4 text-sm text-slate-700">
        <h1 className="text-base font-semibold text-slate-900">This attempt is closed</h1>
        <p className="mt-1">An abandoned attempt cannot be answered.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">Practice attempt</h1>
      <PracticeRunner view={view} />
    </div>
  );
}
