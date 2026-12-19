import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listPracticeAttemptsForUser } from '@services/database/practice-repository';
import { listDocumentsForUser } from '@services/database/documents-repository';
import { listNotesForUser } from '@services/database/notes-repository';
import { listNewsArticles } from '@services/database/news-repository';
import type { DashboardStats } from '@modules/progress-analytics/dashboard-stats';
import { buildDashboardStats } from '@modules/progress-analytics/dashboard-stats';

export async function getDashboardStats(
  userId: string | null,
  timezone: string,
): Promise<DashboardStats> {
  const supabase = await createServerSupabaseClient();
  const [attemptsResult, documentsResult, notesResult, newsResult] = await Promise.all([
    userId ? listPracticeAttemptsForUser(supabase, userId) : Promise.resolve({ data: [], error: null }),
    userId ? listDocumentsForUser(supabase, userId) : Promise.resolve({ data: [], error: null }),
    userId ? listNotesForUser(supabase, userId) : Promise.resolve({ data: [], error: null }),
    listNewsArticles(supabase, { limit: 1, offset: 0 }),
  ]);

  return buildDashboardStats({
    attempts: attemptsResult.data ?? [],
    documents: documentsResult.data ?? [],
    notes: notesResult.data ?? [],
    latestArticle: newsResult.data?.articles[0] ?? null,
    now: new Date(),
    timezone: timezone || 'Asia/Kathmandu',
  });
}
