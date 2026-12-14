/** Fixed values for Current Affairs collection. No dependencies. */

export const NEWS_LIMITS = {
  fetchTimeoutMs: 10_000,
  maxResponseBytes: 2 * 1024 * 1024,
  maxRedirects: 3,
  concurrency: 4,
  maxEntriesPerFeed: 60,
  titleMax: 500,
  descriptionMax: 2000,
  refreshPerWindow: 3,
  refreshWindowMs: 10 * 60 * 1000,
  runningRunMaxAgeMs: 5 * 60 * 1000,
  enrichBatchMax: 12,
  clusterWindowHours: 48,
  clusterMinJaccard: 0.6,
  clusterMinContainment: 0.85,
} as const;

/** Thresholds that turn source rows into a visible health level. */
export const NEWS_HEALTH = {
  /** Failures in a row before a source is shown as degraded. */
  degradedAt: 2,
  /** Failures in a row before a source is shown as failing. */
  failingAt: 3,
  /** Age of the last success after which the whole stream counts as stale. */
  staleAfterMs: 24 * 60 * 60 * 1000,
  /** Sources checked at once by the "check all" action. Small on purpose. */
  checkConcurrency: 2,
} as const;

/** Article retention. Old rows are archived, never deleted. */
export const NEWS_RETENTION = {
  defaultDays: 180,
  minDays: 30,
  maxDays: 3650,
} as const;

/** Digest windows offered on the page. */
export const NEWS_DIGEST = {
  windows: [7, 30] as const,
  defaultDays: 7,
  topArticles: 5,
  maxCategories: 8,
} as const;

/** Scheduled collection prerequisites. The token is compared on the server. */
export const NEWS_WORKER = {
  tokenEnv: 'NEWS_WORKER_TOKEN',
  /** A scheduled run is refused when the last finished run is more recent. */
  minIntervalMs: 30 * 60 * 1000,
} as const;
