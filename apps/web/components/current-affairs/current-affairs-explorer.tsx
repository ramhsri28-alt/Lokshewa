'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  NewsArticle,
  NewsBookmark,
  NewsCategory,
  NewsDigest,
  NewsListResult,
  NewsSource,
  NewsLanguage,
} from '@shared/types/current-affairs';
import { NEWS_CATEGORIES } from '@shared/types/current-affairs';
import { NEWS_DIGEST } from '@shared/constants/current-affairs';
import {
  alsoCoveredBy,
  groupArticlesByCluster,
} from '@modules/current-affairs/study';
import { categoryLabel } from './article-card';
import { streamIsStale, staleMessage } from '@modules/current-affairs/health';
import { requestJson } from '@/lib/client-api';
import { ArticleCard } from './article-card';

const PAGE_SIZE = 30;

interface Filters {
  query: string;
  category: '' | NewsCategory;
  language: '' | NewsLanguage;
  sourceId: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: Filters = {
  query: '',
  category: '',
  language: '',
  sourceId: '',
  from: '',
  to: '',
};

export function CurrentAffairsExplorer({
  sources,
  lastSuccessAt,
}: {
  sources: NewsSource[];
  lastSuccessAt: string | null;
}) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [groupStories, setGroupStories] = useState(true);
  const [digestDays, setDigestDays] = useState<number>(NEWS_DIGEST.defaultDays);
  const [digest, setDigest] = useState<NewsDigest | null>(null);
  const [digestError, setDigestError] = useState<string | null>(null);
  // Read the clock in an effect, not during render, so the page stays stable.
  const [nowMs, setNowMs] = useState<number | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (nextOffset: number, append: boolean) => {
    const mine = ++requestId.current;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(nextOffset),
    });
    if (filters.query.trim()) params.set('q', filters.query.trim());
    if (filters.category) params.set('category', filters.category);
    if (filters.language) params.set('language', filters.language);
    if (filters.sourceId) params.set('sourceId', filters.sourceId);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);

    const result = await requestJson<NewsListResult>(
      `/api/v1/current-affairs/articles?${params.toString()}`,
      'GET',
    );
    if (requestId.current !== mine) return;

    if (!result.ok || !result.data) {
      setError(result.message ?? 'Articles could not be loaded.');
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    setArticles((current) => (append ? [...current, ...result.data!.articles] : result.data!.articles));
    setTotal(result.data.total);
    setOffset(nextOffset);
    setLoading(false);
    setLoadingMore(false);
  }, [filters]);

  useEffect(() => {
    // Defer to the next tick so the loading state is not set synchronously
    // in the effect body (the initial state already shows loading).
    const timer = setTimeout(() => {
      void load(0, false);
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        const result = await requestJson<NewsBookmark[]>('/api/v1/current-affairs/bookmarks', 'GET');
        if (result.ok && result.data) setBookmarked(result.data.map((entry) => entry.articleId));
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        setDigestError(null);
        const result = await requestJson<NewsDigest>(
          `/api/v1/current-affairs/digest?days=${digestDays}`,
          'GET',
        );
        if (result.ok && result.data) setDigest(result.data);
        else setDigestError(result.message ?? 'The review digest could not be loaded.');
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, [digestDays]);

  async function toggleBookmark(article: NewsArticle) {
    const saved = bookmarked.includes(article.id);
    const result = saved
      ? await requestJson<{ articleId: string; saved: boolean }>(
          `/api/v1/current-affairs/bookmarks?articleId=${encodeURIComponent(article.id)}`,
          'DELETE',
        )
      : await requestJson<{ articleId: string; saved: boolean }>(
          '/api/v1/current-affairs/bookmarks',
          'POST',
          { articleId: article.id },
        );
    if (result.ok) {
      setBookmarked((current) =>
        saved ? current.filter((id) => id !== article.id) : [...current, article.id],
      );
    }
  }

  const hasActiveFilters = Object.values(filters).some((value) => value.trim().length > 0);
  const hasMore = offset + PAGE_SIZE < total;
  const stale = nowMs !== null && streamIsStale(lastSuccessAt, nowMs);
  const visible = savedOnly ? articles.filter((article) => bookmarked.includes(article.id)) : articles;
  const groups = groupArticlesByCluster(visible);

  const fieldClass =
    'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';

  return (
    <div className="space-y-4">
      {stale ? (
        <div
          role="status"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <span className="font-semibold">News may be out of date.</span>{' '}
          {staleMessage(lastSuccessAt, nowMs ?? 0)}
        </div>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Review digest</h2>
            <p className="mt-1 text-sm text-slate-600">
              How many articles were collected in the window, by category.
            </p>
          </div>
          <div className="flex gap-2">
            {NEWS_DIGEST.windows.map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setDigestDays(days)}
                aria-pressed={digestDays === days}
                className={
                  digestDays === days
                    ? 'rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white'
                    : 'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50'
                }
              >
                {days} days
              </button>
            ))}
          </div>
        </div>
        {digestError ? <p className="mt-2 text-sm text-red-800">{digestError}</p> : null}
        {!digest && !digestError ? (
          <p className="mt-2 text-sm text-slate-600">Loading the digest…</p>
        ) : null}
        {digest ? (
          digest.total === 0 ? (
            <p className="mt-2 text-sm text-slate-600">
              No articles were collected in the last {digest.days} days.
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-700">
                {digest.total} {digest.total === 1 ? 'article' : 'articles'} in the last{' '}
                {digest.days} days.
              </p>
              <ul className="mt-2 flex flex-wrap gap-2 text-xs">
                {digest.categories.map((entry) => (
                  <li
                    key={entry.category}
                    className="rounded-full bg-slate-100 px-2 py-1 font-medium text-slate-800"
                  >
                    {categoryLabel(entry.category)}: {entry.count}
                  </li>
                ))}
              </ul>
            </>
          )
        ) : null}
      </section>

      <form
        className="grid grid-cols-1 gap-3 rounded-md border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          void load(0, false);
        }}
      >
        <label className="block text-sm">
          <span className="font-medium text-slate-800">Search headlines</span>
          <input
            type="search"
            value={filters.query}
            onChange={(event) => setFilters((f) => ({ ...f, query: event.target.value }))}
            placeholder="Words in the headline"
            className={fieldClass}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">Category</span>
          <select
            value={filters.category}
            onChange={(event) =>
              setFilters((f) => ({ ...f, category: event.target.value as Filters['category'] }))
            }
            className={fieldClass}
          >
            <option value="">All categories</option>
            {NEWS_CATEGORIES.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">Language</span>
          <select
            value={filters.language}
            onChange={(event) =>
              setFilters((f) => ({ ...f, language: event.target.value as Filters['language'] }))
            }
            className={fieldClass}
          >
            <option value="">All languages</option>
            <option value="ne">Nepali</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">Source</span>
          <select
            value={filters.sourceId}
            onChange={(event) => setFilters((f) => ({ ...f, sourceId: event.target.value }))}
            className={fieldClass}
          >
            <option value="">All sources</option>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">From date</span>
          <input
            type="date"
            value={filters.from}
            onChange={(event) => setFilters((f) => ({ ...f, from: event.target.value }))}
            className={fieldClass}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-800">To date</span>
          <input
            type="date"
            value={filters.to}
            onChange={(event) => setFilters((f) => ({ ...f, to: event.target.value }))}
            className={fieldClass}
          />
        </label>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            Apply filters
          </button>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => setFilters(EMPTY_FILTERS)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </form>

      {error ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error}{' '}
          <button type="button" className="font-medium underline" onClick={() => void load(0, false)}>
            Try again
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-slate-600" aria-live="polite">
          Loading articles…
        </p>
      ) : articles.length === 0 && !error ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-white p-6 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {total === 0 && !hasActiveFilters ? 'No articles collected yet' : 'No articles match these filters'}
          </h2>
          <p className="mx-auto mt-2 max-w-prose text-sm text-slate-600">
            {hasActiveFilters
              ? 'Try a different search word, category or date range.'
              : 'Use Refresh collection in source management to collect articles from the enabled feeds.'}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <p aria-live="polite">
              Showing {visible.length} of {total} articles.
            </p>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={savedOnly}
                  onChange={(event) => setSavedOnly(event.target.checked)}
                />
                Saved only
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={groupStories}
                  onChange={(event) => setGroupStories(event.target.checked)}
                />
                Group the same story
              </label>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
              No saved articles on this page. Use “Save for later” on an article.
            </div>
          ) : (
            <div className="space-y-3">
              {!groupStories
                ? visible.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      bookmarked={bookmarked.includes(article.id)}
                      onToggleBookmark={(item) => void toggleBookmark(item)}
                    />
                  ))
                : groups.map((group) => {
                    const primary = group.articles[0];
                    if (!primary) return null;
                    const rest = group.articles.slice(1);
                    return (
                      <div key={group.key} className="space-y-2">
                        <ArticleCard
                          article={primary}
                          related={alsoCoveredBy(group)}
                          bookmarked={bookmarked.includes(primary.id)}
                          onToggleBookmark={(item) => void toggleBookmark(item)}
                        />
                        {rest.length > 0 ? (
                          <details className="rounded-md border border-slate-200 bg-slate-50 p-3">
                            <summary className="cursor-pointer text-sm font-medium text-slate-800">
                              Other reports of this story ({rest.length})
                            </summary>
                            <div className="mt-2 space-y-2">
                              {rest.map((article) => (
                                <ArticleCard
                                  key={article.id}
                                  article={article}
                                  bookmarked={bookmarked.includes(article.id)}
                                  onToggleBookmark={(item) => void toggleBookmark(item)}
                                />
                              ))}
                            </div>
                          </details>
                        ) : null}
                      </div>
                    );
                  })}
            </div>
          )}

          {hasMore ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void load(offset + PAGE_SIZE, true)}
              className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {loadingMore ? 'Loading more…' : 'Load more articles'}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
