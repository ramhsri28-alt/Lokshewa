import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { isAppOwner, listNewsSources, listRecentRuns } from '@services/database/news-repository';
import { ROUTES } from '@shared/constants/app';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { SourceManager } from '@/components/current-affairs/source-manager';

export const metadata: Metadata = { title: 'News sources' };

export default async function DashboardSourcesPage() {
  let user;
  try {
    user = await requireUser(ROUTES.dashboardSources);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }
  void user;

  const supabase = await createServerSupabaseClient();
  const owner = await isAppOwner(supabase);

  if (owner.error) {
    return (
      <EmptyState
        title="Source management is not available"
        description="The owner check could not run. Try again after the Current Affairs migration is applied."
      />
    );
  }
  if (!owner.data) {
    return (
      <EmptyState
        title="Owner only"
        description="News source management is limited to the account owner. Your signed-in account can read Current Affairs, but it cannot change sources."
      />
    );
  }

  const [sourcesResult, runsResult] = await Promise.all([
    listNewsSources(supabase, { includeArchived: true }),
    listRecentRuns(supabase, 10),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">News sources</h1>
        <p className="mt-1 max-w-prose text-sm text-slate-600">
          Add, test, reorder, enable, disable or archive the feeds used for Current Affairs.
          Only verified RSS and Atom feeds should be enabled.
        </p>
      </div>

      <SourceManager
        initialSources={sourcesResult.data ?? []}
        initialRuns={runsResult.data ?? []}
      />

      <p className="text-sm text-slate-600">
        <Link className="font-medium text-slate-900 underline" href={ROUTES.currentAffairs}>
          Open Current Affairs
        </Link>
        {' · '}
        <Link className="font-medium text-slate-900 underline" href={ROUTES.dashboard}>
          Back to the dashboard
        </Link>
      </p>
    </div>
  );
}
