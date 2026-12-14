import { NEWS_DIGEST } from '../../shared/constants/current-affairs';
import type {
  NewsArticle,
  NewsCategory,
  NewsDigest,
  NewsDigestCategoryCount,
} from '../../shared/types/current-affairs';

/**
 * Study views over the shared stream. Pure functions only, so the page and
 * the tests agree on what a cluster and a digest mean.
 */

export interface ClusterGroup {
  /** Cluster id when the stories share one, otherwise the article id. */
  key: string;
  articles: NewsArticle[];
}

/**
 * Group a page of articles by cluster. Order is preserved: the newest story of
 * a cluster comes first and the rest follow it. A story without a cluster is
 * its own group of one.
 */
export function groupArticlesByCluster(articles: NewsArticle[]): ClusterGroup[] {
  const groups: ClusterGroup[] = [];
  const index = new Map<string, ClusterGroup>();

  for (const article of articles) {
    const key = article.clusterId ?? article.id;
    const existing = index.get(key);
    if (existing) {
      existing.articles.push(article);
      continue;
    }
    const group: ClusterGroup = { key, articles: [article] };
    index.set(key, group);
    groups.push(group);
  }

  return groups;
}

/** The other publishers that carried the same story, for the card footer. */
export function alsoCoveredBy(group: ClusterGroup): string[] {
  const names = group.articles
    .slice(1)
    .map((article) => article.sourceName)
    .filter((name) => name.length > 0);
  return Array.from(new Set(names));
}

/** Build a review digest from per-category counts and a top list. */
export function buildDigest(input: {
  days: number;
  categories: NewsDigestCategoryCount[];
  topArticles: NewsArticle[];
  nowMs?: number;
}): NewsDigest {
  const nowMs = input.nowMs ?? Date.now();
  const from = new Date(nowMs - input.days * 24 * 60 * 60 * 1000);
  const categories = input.categories
    .filter((entry) => entry.count > 0)
    .slice(0, NEWS_DIGEST.maxCategories);
  const total = input.categories.reduce((sum, entry) => sum + entry.count, 0);

  return {
    days: input.days,
    from: from.toISOString(),
    to: new Date(nowMs).toISOString(),
    total,
    categories,
    topArticles: input.topArticles.slice(0, NEWS_DIGEST.topArticles),
  };
}

export function categoryCountLabel(entry: NewsDigestCategoryCount): string {
  return `${entry.category}: ${entry.count}`;
}

export function isCategory(value: string): value is NewsCategory {
  return (
    value === 'nepal_governance' ||
    value === 'economy_development' ||
    value === 'international_affairs' ||
    value === 'science_technology' ||
    value === 'environment_disasters' ||
    value === 'education_health_society' ||
    value === 'important_events' ||
    value === 'uncategorized'
  );
}
