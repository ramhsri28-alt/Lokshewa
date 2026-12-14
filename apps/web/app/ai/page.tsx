import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { createOwnerAwareAiRouter } from '@modules/ai-settings/resolve';
import { listConversationsForUser, listMemoriesForUser } from '@services/database/ai-repository';
import { listDocumentsForUser } from '@services/database/documents-repository';
import { ROUTES } from '@shared/constants/app';
import { ConfigNotice } from '@/components/ui/config-notice';
import { StudyCompanion } from '@/components/ai/study-companion';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Study companion' };

export default async function AiPage() {
  let user;
  try {
    user = await requireUser(ROUTES.ai);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [conversations, memories, documents] = await Promise.all([
    listConversationsForUser(supabase, user.id, 10),
    listMemoriesForUser(supabase, user.id, { status: 'active' }),
    listDocumentsForUser(supabase, user.id),
  ]);
  const status = (await createOwnerAwareAiRouter({ supabase, userId: user.id })).describe();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Study companion</h1>
        <p className="mt-1 text-sm text-slate-600">
          Ask about your uploaded documents, notes, approved questions and submitted results. The
          answer is a study aid, not an official PSC fact. Every answer shows the source it read.
        </p>
      </div>

      {conversations.error || memories.error || documents.error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <h2 className="text-base font-semibold">The companion could not load</h2>
          <p className="mt-1">
            {conversations.error?.message ??
              memories.error?.message ??
              documents.error?.message ??
              'An unknown error occurred.'}
          </p>
          <p className="mt-2 text-xs">
            If this is a new project, apply the migration
            <code className="mx-1 rounded bg-white px-1">20261216000000_create_ai_study_companion.sql</code>
            first.
          </p>
        </div>
      ) : (
        <StudyCompanion
          enabled={status.enabled}
          provider={status.provider}
          isMock={status.isMock}
          statusMessage={status.message}
          conversations={(conversations.data ?? []).map((conversation) => ({
            id: conversation.id,
            title: conversation.title,
          }))}
          memories={memories.data ?? []}
          documents={(documents.data ?? []).map((document) => ({
            id: document.id,
            title: document.title,
          }))}
        />
      )}

      <p className="text-sm text-slate-600">
        <Link className="font-medium text-slate-900 underline" href={ROUTES.dashboard}>
          Back to the dashboard
        </Link>
      </p>
    </div>
  );
}
