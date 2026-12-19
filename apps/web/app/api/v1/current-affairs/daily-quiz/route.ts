import { NextRequest } from 'next/server';
import { requireApiUser } from '@/lib/api/authenticated';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { createOwnerAwareAiRouter } from '@modules/ai-settings/resolve';
import { listNewsArticles } from '@services/database/news-repository';
import { getDailyQuiz, insertDailyQuiz, type DailyQuizQuestion } from '@services/database/news-repository';


export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const date = request.nextUrl.searchParams.get('date') ?? new Date().toISOString().slice(0, 10);

  const existing = await getDailyQuiz(auth.supabase, auth.user.id, date);
  if (existing.error) {
    return noStore(jsonError(existing.error.code, existing.error.message, 400));
  }
  if (existing.data && existing.data.questions.length > 0) {
    return noStore(jsonOk({ quiz: existing.data }));
  }

  // Generate
  const articlesResult = await listNewsArticles(auth.supabase, { limit: 5, offset: 0 });
  const articles = articlesResult.data?.articles ?? [];
  if (articles.length === 0) {
    return noStore(jsonError('invalid_input', 'No current affairs briefs yet. Collect news first.', 400));
  }

  const router = await createOwnerAwareAiRouter({ supabase: auth.supabase, userId: auth.user.id });
  const briefs = articles.map((a) => `- ${a.title}${a.aiSummary ? ': ' + a.aiSummary : ''}`).join('\n');
  const prompt = `Create 5 multiple-choice questions from these news briefs. Return ONLY a JSON array with 5 objects: {"question":"...","options":["a","b","c","d"],"correctIndex":0,"explanation":"..."}. News:\n${briefs}`;

  const result = await router.generate({
    userId: auth.user.id,
    messages: [{ role: 'user', content: prompt }],
    maxOutputTokens: 1200,
    temperature: 0.3,
  });

  if (result.error || !result.data) {
    return noStore(jsonError(result.error?.code ?? 'provider_unavailable', result.error?.message ?? 'AI failed.', 503));
  }

  let questions: DailyQuizQuestion[] = [];
  try {
    const match = result.data.text.match(/\[[\s\S]*\]/);
    const parsed = JSON.parse(match ? match[0] : result.data.text);
    if (Array.isArray(parsed)) {
      questions = parsed
        .slice(0, 5)
        .map((q: unknown) => {
          const rec = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
          return {
            question: String(rec.question ?? ''),
            options: Array.isArray(rec.options) ? rec.options.map((o: unknown) => String(o)) : [],
            correctIndex: Number.isInteger(rec.correctIndex) ? (rec.correctIndex as number) : 0,
            explanation: String(rec.explanation ?? ''),
          };
        })
        .filter((q) => q.question && q.options.length >= 2);
    }
  } catch {
    questions = [];
  }

  if (questions.length === 0) {
    return noStore(jsonError('provider_unavailable', 'The AI did not return usable questions. Try again.', 503));
  }

  const saved = await insertDailyQuiz(auth.supabase, auth.user.id, date, questions);
  if (saved.error) {
    return noStore(jsonError(saved.error.code, saved.error.message, 400));
  }
  return noStore(jsonOk({ quiz: saved.data }));
}
