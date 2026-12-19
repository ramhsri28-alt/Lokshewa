import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { latestSuccessfulRun, listNewsSources } from '@services/database/news-repository';
import { ROUTES } from '@shared/constants/app';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CurrentAffairsExplorer } from '@/components/current-affairs/current-affairs-explorer';
import { DailyQuiz } from '@/components/current-affairs/daily-quiz';

export const metadata: Metadata = { title: 'Current Affairs' };

export default async function CurrentAffairsPage() {
  let user;
  try {
    user = await requireUser(ROUTES.currentAffairs);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }
  void user;

  const supabase = await createServerSupabaseClient();
  const [sourcesResult, runResult] = await Promise.all([
    listNewsSources(supabase),
    latestSuccessfulRun(supabase),
  ]);
  const sources = sourcesResult.data ?? [];
  const lastSuccessAt = runResult.data?.finishedAt ?? runResult.data?.startedAt ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Current Affairs</h1>
        <p className="mt-1 max-w-prose text-sm text-slate-600">
          Headlines collected from public news feeds. Each item keeps its publisher name,
          its own headline and a link to the original article. An AI summary, when one
          exists, is shown in its own box and is never mixed with the publisher text.
        </p>
      </div>

      <CurrentAffairsExplorer sources={sources} lastSuccessAt={lastSuccessAt} />

      <DailyQuiz />

      <p className="text-sm text-slate-600">
        <Link className="font-medium text-slate-900 underline" href={ROUTES.dashboard}>
          Back to the dashboard
        </Link>
      </p>
    </div>
  );
}
