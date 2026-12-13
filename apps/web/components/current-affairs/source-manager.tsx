'use client';

import { useState } from 'react';
import type {
  CollectionReport,
  NewsCollectionRun,
  NewsSource,
  NewsSourceStatus,
} from '@shared/types/current-affairs';
import { requestJson } from '@/lib/client-api';

function formatDateTime(value: string | null): string {
  if (!value) return 'Never';
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

const selectClass =
  'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900';
const inputClass = selectClass;

interface SourceDraft {
  name: string;
  feedUrl: string;
  siteUrl: string;
  language: 'ne' | 'en';
  region: NewsSource['region'];
  sourceType: NewsSource['sourceType'];
  status: NewsSourceStatus;
}

function draftOf(source: NewsSource): SourceDraft {
  return {
    name: source.name,
    feedUrl: source.feedUrl,
    siteUrl: source.siteUrl ?? '',
    language: source.language,
    region: source.region,
    sourceType: source.sourceType,
    status: source.status,
  };
}

export function SourceManager({
  initialSources,
  initialRuns,
}: {
  initialSources: NewsSource[];
  initialRuns: NewsCollectionRun[];
}) {
  const [sources, setSources] = useState(initialSources);
  const [runs, setRuns] = useState(initialRuns);
  const [drafts, setDrafts] = useState<Record<string, SourceDraft>>(() =>
    Object.fromEntries(initialSources.map((source) => [source.id, draftOf(source)])),
  );
  const [newDraft, setNewDraft] = useState<SourceDraft>({
    name: '',
    feedUrl: '',
    siteUrl: '',
    language: 'en',
    region: 'international',
    sourceType: 'news',
    status: 'disabled',
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState<CollectionReport | null>(null);

  async function runBusy(id: string, action: () => Promise<void>) {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      await action();
    } finally {
      setBusyId(null);
    }
  }

  function setDraft(id: string, patch: Partial<SourceDraft>) {
    setDrafts((current) => ({
      ...current,
      [id]: { ...(current[id] ?? draftOf(sources.find((s) => s.id === id)!)), ...patch },
    }));
  }

  async function saveSource(source: NewsSource) {
    const draft = drafts[source.id];
    if (!draft) return;
    await runBusy(source.id, async () => {
      const result = await requestJson<NewsSource>(`/api/v1/current-affairs/sources/${source.id}`, 'PATCH', {
        name: draft.name,
        feedUrl: draft.feedUrl,
        siteUrl: draft.siteUrl.trim() ? draft.siteUrl : null,
        language: draft.language,
        region: draft.region,
        sourceType: draft.sourceType,
        status: draft.status,
        priority: source.priority,
      });
      if (!result.ok || !result.data) {
        setError(result.message ?? 'The source could not be saved.');
        return;
      }
      setSources((current) => current.map((s) => (s.id === source.id ? result.data! : s)));
      setDrafts((current) => ({ ...current, [source.id]: draftOf(result.data!) }));
      setMessage(`Saved ${result.data.name}.`);
    });
  }

  async function setStatus(source: NewsSource, status: NewsSourceStatus) {
    await runBusy(source.id, async () => {
      const result = await requestJson<NewsSource>(`/api/v1/current-affairs/sources/${source.id}`, 'PATCH', { status });
      if (!result.ok || !result.data) {
        setError(result.message ?? 'The source status could not be changed.');
        return;
      }
      setSources((current) => current.map((s) => (s.id === source.id ? result.data! : s)));
      setMessage(status === 'archived' ? `Archived ${source.name}. Its articles stay.` : `${source.name} is now ${status}.`);
    });
  }

  async function move(sourceId: string, direction: -1 | 1) {
    const next = [...sources].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
    const index = next.findIndex((s) => s.id === sourceId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= next.length) return;
    const swap = next[index];
    next[index] = next[target]!;
    next[target] = swap!;
    await runBusy(sourceId, async () => {
      const result = await requestJson<NewsSource[]>('/api/v1/current-affairs/sources/reorder', 'POST', {
        ids: next.map((s) => s.id),
      });
      if (!result.ok || !result.data) {
        setError(result.message ?? 'The order could not be saved.');
        return;
      }
      setSources(result.data);
      setMessage('Source order saved.');
    });
  }

  async function validateFeed(feedUrl: string) {
    const result = await requestJson<{ valid: boolean; message: string; sampleTitle: string | null; entriesSeen: number }>(
      '/api/v1/current-affairs/sources/validate',
      'POST',
      { feedUrl },
    );
    if (!result.ok || !result.data) {
      setError(result.message ?? 'The feed could not be tested.');
      return;
    }
    if (result.data.valid) {
      setMessage(
        `${result.data.message}${result.data.sampleTitle ? ` First headline: ${result.data.sampleTitle}` : ''}`,
      );
    } else {
      setError(result.data.message);
    }
  }

  async function addSource() {
    await runBusy('new', async () => {
      const result = await requestJson<NewsSource>('/api/v1/current-affairs/sources', 'POST', {
        name: newDraft.name,
        feedUrl: newDraft.feedUrl,
        siteUrl: newDraft.siteUrl.trim() ? newDraft.siteUrl : null,
        language: newDraft.language,
        region: newDraft.region,
        sourceType: newDraft.sourceType,
        status: 'disabled',
        priority: 100,
      });
      if (!result.ok || !result.data) {
        setError(result.message ?? 'The source could not be added.');
        return;
      }
      setSources((current) => [...current, result.data!]);
      setDrafts((current) => ({ ...current, [result.data!.id]: draftOf(result.data!) }));
      setNewDraft({ name: '', feedUrl: '', siteUrl: '', language: 'en', region: 'international', sourceType: 'news', status: 'disabled' });
      setMessage(`Added ${result.data.name}. It starts disabled; test the feed, then enable it.`);
    });
  }

  async function refresh() {
    setRefreshing(true);
    setError(null);
    setMessage(null);
    const result = await requestJson<CollectionReport>('/api/v1/current-affairs/collect', 'POST');
    setRefreshing(false);
    if (!result.ok || !result.data) {
      setError(result.message ?? 'Collection could not be started.');
      return;
    }
    setReport(result.data);
    setMessage(
      `Collection finished: ${result.data.sourcesSucceeded} of ${result.data.sourcesAttempted} sources worked, ${result.data.articlesInserted} new articles, ${result.data.articlesDuplicate} already had.`,
    );
    const list = await requestJson<NewsSource[]>('/api/v1/current-affairs/sources', 'GET');
    if (list.ok && list.data) setSources(list.data);
    setRuns((current) => [
      {
        id: result.data!.runId ?? 'latest',
        startedBy: null,
        status: result.data!.status,
        sourcesAttempted: result.data!.sourcesAttempted,
        sourcesSucceeded: result.data!.sourcesSucceeded,
        sourcesFailed: result.data!.sourcesFailed,
        articlesSeen: result.data!.articlesSeen,
        articlesInserted: result.data!.articlesInserted,
        articlesDuplicate: result.data!.articlesDuplicate,
        articlesSkipped: result.data!.articlesSkipped,
        errorMessage: null,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      },
      ...current,
    ]);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Manual collection</h2>
            <p className="mt-1 text-sm text-slate-600">
              Collects from enabled feeds now. News does not update by itself while the app
              is not running; a future scheduled job can reuse this same action.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {refreshing ? 'Collecting…' : 'Refresh collection'}
          </button>
        </div>
        {report ? (
          <p className="mt-3 text-sm text-slate-700">
            Last run: {report.sourcesSucceeded} of {report.sourcesAttempted} sources succeeded,{' '}
            {report.sourcesFailed} failed. {report.articlesInserted} new articles,{' '}
            {report.articlesDuplicate} duplicates skipped, {report.articlesSkipped} entries skipped.
          </p>
        ) : null}
        {runs.length > 0 ? (
          <ul className="mt-3 space-y-1 text-sm text-slate-600">
            {runs.slice(0, 5).map((run) => (
              <li key={run.id}>
                {formatDateTime(run.startedAt)} — {run.status}: {run.sourcesSucceeded} of{' '}
                {run.sourcesAttempted} sources, {run.articlesInserted} new, {run.articlesDuplicate} duplicates.
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {error ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      ) : null}
      {message ? (
        <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {message}
        </div>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Add a source</h2>
        <p className="mt-1 text-sm text-slate-600">
          Add the feed address, test it, then enable it. A new source starts disabled.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium text-slate-800">Name</span>
            <input value={newDraft.name} onChange={(e) => setNewDraft({ ...newDraft, name: e.target.value })} className={inputClass} placeholder="Publisher name" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-800">Feed address (RSS or Atom)</span>
            <input value={newDraft.feedUrl} onChange={(e) => setNewDraft({ ...newDraft, feedUrl: e.target.value })} className={inputClass} placeholder="https://example.com/feed" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-800">Site address</span>
            <input value={newDraft.siteUrl} onChange={(e) => setNewDraft({ ...newDraft, siteUrl: e.target.value })} className={inputClass} placeholder="https://example.com" />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-sm">
              <span className="font-medium text-slate-800">Language</span>
              <select value={newDraft.language} onChange={(e) => setNewDraft({ ...newDraft, language: e.target.value as SourceDraft['language'] })} className={selectClass}>
                <option value="en">English</option>
                <option value="ne">Nepali</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-800">Region</span>
              <select value={newDraft.region} onChange={(e) => setNewDraft({ ...newDraft, region: e.target.value as SourceDraft['region'] })} className={selectClass}>
                <option value="nepal">Nepal</option>
                <option value="international">International</option>
                <option value="official">Official</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-800">Type</span>
              <select value={newDraft.sourceType} onChange={(e) => setNewDraft({ ...newDraft, sourceType: e.target.value as SourceDraft['sourceType'] })} className={selectClass}>
                <option value="news">News</option>
                <option value="technology">Technology</option>
                <option value="science">Science</option>
                <option value="official">Official</option>
              </select>
            </label>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void runBusy('new-test', () => validateFeed(newDraft.feedUrl))} disabled={busyId !== null} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
            Test feed address
          </button>
          <button type="button" onClick={() => void addSource()} disabled={busyId !== null} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">
            Add source
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Sources ({sources.length})</h2>
        {sources.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
            No sources yet. Add a verified RSS or Atom feed above.
          </p>
        ) : null}
        {[...sources]
          .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))
          .map((source) => {
            const draft = drafts[source.id] ?? draftOf(source);
            const busy = busyId === source.id;
            return (
              <article key={source.id} className="rounded-md border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">{source.name}</h3>
                    <p className="break-all text-xs text-slate-500">{source.feedUrl}</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Status: <span className="font-medium">{source.status}</span> · Last success:{' '}
                      {formatDateTime(source.lastSuccessAt)} · Last checked: {formatDateTime(source.lastCheckedAt)}
                      {source.consecutiveFailures > 0 ? ` · Failures in a row: ${source.consecutiveFailures}` : ''}
                    </p>
                    {source.lastError ? (
                      <p className="mt-1 text-xs text-red-700">Last error: {source.lastError}</p>
                    ) : null}
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
                    Order {source.priority}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-sm">
                    <span className="font-medium text-slate-800">Name</span>
                    <input value={draft.name} onChange={(e) => setDraft(source.id, { name: e.target.value })} className={inputClass} />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium text-slate-800">Feed address</span>
                    <input value={draft.feedUrl} onChange={(e) => setDraft(source.id, { feedUrl: e.target.value })} className={inputClass} />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium text-slate-800">Site address</span>
                    <input value={draft.siteUrl} onChange={(e) => setDraft(source.id, { siteUrl: e.target.value })} className={inputClass} />
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block text-sm">
                      <span className="font-medium text-slate-800">Language</span>
                      <select value={draft.language} onChange={(e) => setDraft(source.id, { language: e.target.value as SourceDraft['language'] })} className={selectClass}>
                        <option value="en">English</option>
                        <option value="ne">Nepali</option>
                      </select>
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-slate-800">Region</span>
                      <select value={draft.region} onChange={(e) => setDraft(source.id, { region: e.target.value as SourceDraft['region'] })} className={selectClass}>
                        <option value="nepal">Nepal</option>
                        <option value="international">International</option>
                        <option value="official">Official</option>
                      </select>
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-slate-800">Type</span>
                      <select value={draft.sourceType} onChange={(e) => setDraft(source.id, { sourceType: e.target.value as SourceDraft['sourceType'] })} className={selectClass}>
                        <option value="news">News</option>
                        <option value="technology">Technology</option>
                        <option value="science">Science</option>
                        <option value="official">Official</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void saveSource(source)} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">
                    Save changes
                  </button>
                  <button type="button" disabled={busy} onClick={() => void runBusy(source.id, () => validateFeed(draft.feedUrl))} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
                    Test feed
                  </button>
                  {source.status !== 'enabled' ? (
                    <button type="button" disabled={busy} onClick={() => void setStatus(source, 'enabled')} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
                      Enable
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => void setStatus(source, 'disabled')} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
                      Disable
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void move(source.id, -1)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
                    Move up
                  </button>
                  <button type="button" disabled={busy} onClick={() => void move(source.id, 1)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
                    Move down
                  </button>
                  {source.status !== 'archived' ? (
                    <button type="button" disabled={busy} onClick={() => void setStatus(source, 'archived')} className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-60">
                      Archive
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => void setStatus(source, 'disabled')} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-60">
                      Unarchive
                    </button>
                  )}
                </div>
              </article>
            );
          })}
      </section>
    </div>
  );
}
