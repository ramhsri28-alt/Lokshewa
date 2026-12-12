import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { practiceOverview } from '@modules/question-bank/practice-service';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DigitalStartForm } from '@/components/omr/digital-start-form';

export const metadata: Metadata = { title: 'Digital OMR' };

export default async function DigitalStartPage({
  searchParams,
}: {
  searchParams: Promise<{ paperId?: string }>;
}) {
  const { paperId } = await searchParams;
  let user;
  try {
    user = await requireUser('/omr/digital');
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }
  const supabase = await createServerSupabaseClient();
  const result = await practiceOverview(supabase, user.id);
  if (result.error || !result.data) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">Digital OMR could not load</h1>
        <p className="mt-1">{result.error?.message ?? 'Unknown error.'}</p>
      </div>
    );
  }
  const papers = result.data.papers.filter((paper) => paper.simulationReady);
  if (paperId && !papers.some((paper) => paper.id === paperId)) notFound();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Digital OMR</h1>
        <p className="mt-1 text-sm text-slate-600">
          Answer on screen. Each answer saves at once. The correct answers are shown only after
          you submit.
        </p>
      </div>
      <DigitalStartForm papers={papers} initialPaperId={paperId ?? papers[0]?.id ?? ''} />
    </div>
  );
}
