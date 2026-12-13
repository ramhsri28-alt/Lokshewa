import { NEWS_LIMITS } from '../../shared/constants/current-affairs';
import type { NewsLanguage } from '../../shared/types/current-affairs';

/**
 * Story clustering. Two articles join one cluster only when their titles are
 * strongly alike: the same language, publication dates close together, a
 * shared distinctive word, and high token overlap. A shared keyword alone
 * never merges two stories. Original rows keep their own source attribution;
 * the cluster id only groups them for reading.
 */

export interface ClusterCandidate {
  id: string;
  title: string;
  language: NewsLanguage;
  publishedAt: string | null;
  canonicalUrl: string;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'as', 'at', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'from', 'after',
  'over', 'amid', 'says', 'say', 'new', 'india', 'nepal',
]);

export function tokenizeTitle(title: string): string[] {
  const cleaned = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ');
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokens) {
    const trimmed = token.replace(/^-+|-+$/g, '');
    if (trimmed.length < 3 || STOP_WORDS.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

function containment(a: Set<string>, b: Set<string>): number {
  const smaller = Math.min(a.size, b.size);
  if (smaller === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / smaller;
}

/** A distinctive word: long, or contains a digit, or is not very common. */
function sharedDistinctive(a: Set<string>, b: Set<string>): boolean {
  for (const token of a) {
    if (!b.has(token)) continue;
    if (/\d/.test(token) || token.length >= 8) return true;
  }
  return false;
}

export function isSameStory(a: ClusterCandidate, b: ClusterCandidate): boolean {
  if (a.canonicalUrl && b.canonicalUrl && a.canonicalUrl === b.canonicalUrl) return true;
  if (a.language !== b.language) return false;

  if (a.publishedAt && b.publishedAt) {
    const diffMs = Math.abs(new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime());
    if (!Number.isFinite(diffMs)) return false;
    if (diffMs > NEWS_LIMITS.clusterWindowHours * 60 * 60 * 1000) return false;
  }

  const tokensA = new Set(tokenizeTitle(a.title));
  const tokensB = new Set(tokenizeTitle(b.title));
  if (tokensA.size < 2 || tokensB.size < 2) return false;
  if (!sharedDistinctive(tokensA, tokensB)) return false;
  return (
    jaccard(tokensA, tokensB) >= NEWS_LIMITS.clusterMinJaccard &&
    containment(tokensA, tokensB) >= NEWS_LIMITS.clusterMinContainment
  );
}

/**
 * Assign each new article to the cluster of the most similar recent article,
 * or give it a fresh cluster id. Returns only the assignments that change.
 */
export function clusterArticles(
  fresh: ClusterCandidate[],
  recent: ClusterCandidate[],
  makeClusterId: () => string,
): Array<{ id: string; clusterId: string; clusterTitle: string }> {
  const assigned: Array<{ id: string; clusterId: string; clusterTitle: string }> = [];
  const pool: Array<ClusterCandidate & { clusterId: string; clusterTitle: string }> = recent
    .filter((item) => item.id)
    .map((item) => ({
      ...item,
      clusterId: (item as ClusterCandidate & { clusterId?: string }).clusterId ?? item.id,
      clusterTitle: (item as ClusterCandidate & { clusterTitle?: string }).clusterTitle ?? item.title,
    }));

  for (const article of fresh) {
    const match = pool.find((candidate) => isSameStory(article, candidate));
    if (match) {
      assigned.push({ id: article.id, clusterId: match.clusterId, clusterTitle: match.clusterTitle });
    } else {
      const clusterId = makeClusterId();
      assigned.push({ id: article.id, clusterId, clusterTitle: article.title });
      pool.push({ ...article, clusterId, clusterTitle: article.title });
    }
  }
  return assigned;
}
