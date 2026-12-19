import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listPracticeAttemptsForUser, listPracticeResults } from '@services/database/practice-repository';
import { listDocumentsForUser } from '@services/database/documents-repository';
import { listNotesForUser } from '@services/database/notes-repository';
import { listNewsArticles } from '@services/database/news-repository';
import { listQuestions } from '@services/database/questions-repository';
import { listSyllabusTree } from '@services/database/examination-repository';
import type { DashboardStats } from '@modules/progress-analytics/dashboard-stats';
import { buildDashboardStats } from '@modules/progress-analytics/dashboard-stats';

export async function getDashboardStats(
  userId: string | null,
  timezone: string,
): Promise<DashboardStats> {
  const supabase = await createServerSupabaseClient();
  const [attemptsResult, documentsResult, notesResult, newsResult, questionsResult, treeResult] = await Promise.all([
    userId ? listPracticeAttemptsForUser(supabase, userId) : Promise.resolve({ data: [], error: null }),
    userId ? listDocumentsForUser(supabase, userId) : Promise.resolve({ data: [], error: null }),
    userId ? listNotesForUser(supabase, userId) : Promise.resolve({ data: [], error: null }),
    listNewsArticles(supabase, { limit: 1, offset: 0 }),
    userId ? listQuestions(supabase, userId) : Promise.resolve({ data: [], error: null }),
    listSyllabusTree(supabase),
  ]);

  const stats = buildDashboardStats({
    attempts: attemptsResult.data ?? [],
    documents: documentsResult.data ?? [],
    notes: notesResult.data ?? [],
    latestArticle: newsResult.data?.articles[0] ?? null,
    now: new Date(),
    timezone: timezone || 'Asia/Kathmandu',
  });

  // Weak topics from graded attempts.
  if (userId) {
    const graded = (attemptsResult.data ?? []).filter(
      (a) => a.status === 'submitted' || a.status === 'evaluated',
    );
    const subjectStats = new Map<string, { correct: number; total: number }>();
    const questionMap = new Map((questionsResult.data ?? []).map((q) => [q.id, q]));
    const subjectTitle = new Map<string, string>();
    for (const subject of treeResult.data ?? []) {
      // tree is subjects->chapters->topics; collect subject titles
      if (subject && typeof subject === 'object' && 'id' in subject && 'title' in subject) {
        subjectTitle.set(String((subject as { id: string }).id), String((subject as { title: string }).title));
      }
    }
    // treeResult.data may be nested; flatten subjects
    const flatSubjects: { id: string; title: string }[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      const rec = node as Record<string, unknown>;
      if (typeof rec.id === 'string' && typeof rec.title === 'string' && rec.children === undefined && rec.subjects === undefined && rec.chapters === undefined) {
        // leaf topic; skip
      }
      if (typeof rec.id === 'string' && typeof rec.title === 'string' && (rec.children || rec.chapters || rec.topics)) {
        flatSubjects.push({ id: rec.id, title: rec.title });
      }
      Object.values(rec).forEach(walk);
    };
    walk(treeResult.data);
    for (const s of flatSubjects) subjectTitle.set(s.id, s.title);

    for (const attempt of graded) {
      const results = await listPracticeResults(supabase, attempt.id);
      for (const r of results.data ?? []) {
        if (!r.questionId) continue;
        const q = questionMap.get(r.questionId);
        const key = q?.subjectId ?? 'unmapped';
        const entry = subjectStats.get(key) ?? { correct: 0, total: 0 };
        entry.total += 1;
        if (r.isCorrect) entry.correct += 1;
        subjectStats.set(key, entry);
      }
    }
    stats.weakTopics = [...subjectStats.entries()]
      .filter(([, v]) => v.total >= 3)
      .map(([id, v]) => ({
        id,
        label: subjectTitle.get(id) ?? (id === 'unmapped' ? 'Unmapped questions' : id),
        accuracy: Math.round((v.correct / v.total) * 100),
      }))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 5);

    // Revise today: oldest by lastReviewedAt/updatedAt
    const notes = notesResult.data ?? [];
    stats.reviseNotes = [...notes]
      .sort((a, b) => {
        const aTime = a.lastReviewedAt ?? a.updatedAt ?? a.createdAt;
        const bTime = b.lastReviewedAt ?? b.updatedAt ?? b.createdAt;
        return new Date(aTime).getTime() - new Date(bTime).getTime();
      })
      .slice(0, 5)
      .map((n) => ({ id: n.id, title: n.title }));
  }

  return stats;
}
