import type { NewsArticle } from '@shared/types/current-affairs';
import { NEWS_CATEGORIES } from '@shared/types/current-affairs';

function formatDate(value: string | null): string {
  if (!value) return 'Date not given by the source';
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

export function categoryLabel(value: string): string {
  return NEWS_CATEGORIES.find((category) => category.value === value)?.label ?? 'Uncategorized';
}

/**
 * One article. The three text kinds stay apart on screen:
 * the publisher headline, the publisher description, and any AI summary.
 */
export function ArticleCard({ article }: { article: NewsArticle }) {
  return (
    <article className="rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-800">
          {categoryLabel(article.category)}
        </span>
        <span>{article.sourceName}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={article.publishedAt ?? undefined}>{formatDate(article.publishedAt)}</time>
        <span aria-hidden="true">·</span>
        <span>{article.language === 'ne' ? 'Nepali' : 'English'}</span>
      </div>

      <h2 className="mt-2 text-lg font-semibold leading-snug text-slate-900">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline-offset-2 hover:underline"
        >
          {article.title}
        </a>
      </h2>

      {article.description ? (
        <p className="mt-2 text-sm leading-relaxed text-slate-700">{article.description}</p>
      ) : (
        <p className="mt-2 text-sm italic text-slate-500">The publisher gave no short description.</p>
      )}

      {article.aiSummary ? (
        <div className="mt-3 rounded-md border border-indigo-100 bg-indigo-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">
            AI summary{article.aiProvider ? ` · ${article.aiProvider}` : ''}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-indigo-950">{article.aiSummary}</p>
          {article.aiKeyFacts && article.aiKeyFacts.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-indigo-950">
              {article.aiKeyFacts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <p className="mt-3 text-sm">
        <a
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-slate-900 underline"
        >
          Read the original at {article.sourceName}
        </a>
      </p>
    </article>
  );
}
