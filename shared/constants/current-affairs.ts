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
