import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { listAttemptsForUser } from '@services/database/attempts-repository';
import {
  countSyllabusNodesPerPaper,
  listConfigurations,
  listPapers,
  listSyllabusVersions,
} from '@services/database/examination-repository';
import {
  composePaperOverviews,
  latestConfigurationFor,
  readinessLabel,
} from '@modules/examination';
import { ROUTES } from '@shared/constants/app';
import { PAPER_LABELS } from '@shared/constants/examination';
import type { PaperCode } from '@shared/types/examination';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Examination' };

function formatDate(value: string | null): string {
  if (!value) return 'Not recorded';
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

function configurationNote(
  status: string | null,
  availability: string | null,
): string {
  if (!status) return 'No configuration row exists. Every value is unknown.';
  if (status === 'unknown') return 'A configuration row exists, but its values are not captured.';
  if (status === 'draft') return 'Draft configuration. Not usable.';
  if (status === 'verified') return 'Verified, not yet approved. Not usable.';
  if (status === 'retired') return 'Retired. Kept for history.';
  return availability === 'unavailable'
    ? 'Approved and active, but not open for a new attempt.'
    : `Approved and active. Availability: ${availability ?? 'unknown'}.`;
}

export default async function ExaminationPage() {
  let user;
  try {
    user = await requireUser(ROUTES.examination);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [papersResult, versionsResult, configurationsResult, countsResult, attemptsResult] =
    await Promise.all([
      listPapers(supabase),
      listSyllabusVersions(supabase),
      listConfigurations(supabase),
      countSyllabusNodesPerPaper(supabase),
      listAttemptsForUser(supabase, user.id),
    ]);

  const loadError =
    papersResult.error ??
    versionsResult.error ??
    configurationsResult.error ??
    countsResult.error ??
    attemptsResult.error;

  if (loadError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">The examination view could not load</h1>
        <p className="mt-1">{loadError.message}</p>
      </div>
    );
  }

  const papers = papersResult.data ?? [];
  const versions = versionsResult.data ?? [];
  const configurations = configurationsResult.data ?? [];
  const overviews = composePaperOverviews({
    papers,
    syllabusVersions: versions,
    configurations,
    nodeCounts: countsResult.data ?? {},
  });
  const attempts = attemptsResult.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Examination</h1>
        <p className="mt-1 text-sm text-slate-600">
          Structure for Paper I, Paper II and Paper III. No syllabus and no examination rule is
          recorded yet, so nothing here is official.
        </p>
      </div>

      <section className="space-y-3">
        {overviews.length === 0 ? (
          <EmptyState
            title="No examination rows"
            description="The structure migration has not been applied to this database yet."
          />
        ) : (
          overviews.map((paper) => {
            const versionsForPaper = versions.filter((version) => version.paperId === paper.id);
            const configuration = latestConfigurationFor(configurations, paper.id);
            return (
              <article
                key={paper.id}
                className="rounded-md border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {PAPER_LABELS[paper.code as PaperCode] ?? paper.name}
                  </h2>
                  <span className="rounded-full border border-slate-300 px-2 py-0.5 text-xs text-slate-600">
                    {paper.status}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">{readinessLabel(paper.readiness)}</p>

                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Syllabus versions</dt>
                    <dd className="text-slate-900">{versionsForPaper.length}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Active syllabus version</dt>
                    <dd className="text-slate-900">
                      {paper.syllabus.activeVersionLabel ?? 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Syllabus rows</dt>
                    <dd className="text-slate-900">{paper.syllabus.contentNodeCount}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Configuration</dt>
                    <dd className="text-slate-900">
                      {paper.configuration.versionLabel ?? 'None'}{' '}
                      ({paper.configuration.status ?? 'unknown'})
                    </dd>
                  </div>
                </dl>

                <p className="mt-3 text-xs text-slate-500">
                  {configurationNote(
                    paper.configuration.status,
                    paper.configuration.availability,
                  )}
                </p>
                {configuration ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Duration, question count and marks: not shown here until they are verified.
                  </p>
                ) : null}
              </article>
            );
          })
        )}
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Your attempts</h2>
        {attempts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No attempt exists. An attempt needs an approved, active and open configuration. No
            paper has one yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-2 text-sm">
            {attempts.map((attempt) => (
              <li
                key={attempt.id}
                className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2 last:border-0"
              >
                <span className="font-mono text-xs text-slate-600">{attempt.id}</span>
                <span className="text-slate-900">{attempt.status}</span>
                <span className="text-slate-500">Created {formatDate(attempt.createdAt)}</span>
                <span className="text-slate-500">
                  {attempt.score === null ? 'No score' : `Score ${attempt.score}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap gap-3 text-sm">
        <Link
          href={ROUTES.omr}
          className="rounded-md border border-slate-900 bg-slate-900 px-4 py-2 font-medium text-white no-underline"
        >
          Open OMR
        </Link>
        <Link
          href={ROUTES.dashboard}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-900 no-underline"
        >
          Dashboard
        </Link>
      </div>
    </div>
  );
}
