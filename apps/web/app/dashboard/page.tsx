import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { getPreferences, getProfile } from '@services/database/profiles-repository';
import { LANGUAGES, ROUTES } from '@shared/constants/app';
import { SignOutForm } from '@/components/auth/sign-out-form';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Dashboard' };

function languageLabel(value: string): string {
  return LANGUAGES.find((language) => language.value === value)?.label ?? value;
}

export default async function DashboardPage() {
  let user;
  try {
    user = await requireUser(ROUTES.dashboard);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [profileResult, preferencesResult] = await Promise.all([
    getProfile(supabase, user.id),
    getPreferences(supabase, user.id),
  ]);
  const profile = profileResult.data;
  const preferences = preferencesResult.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            {profile?.displayName ? `Signed in as ${profile.displayName}.` : 'Signed in.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ROUTES.documents}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Documents
          </Link>
          <Link
            href={ROUTES.examination}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Examination
          </Link>
          <Link
            href={ROUTES.ai}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Study companion
          </Link>
          <Link
            href={ROUTES.currentAffairs}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Current Affairs
          </Link>
          <Link
            href={ROUTES.settings}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Settings
          </Link>
          <SignOutForm />
        </div>
      </div>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Account</h2>
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="text-slate-900">{user.email ?? 'Not available'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Display name</dt>
            <dd className="text-slate-900">{profile?.displayName ?? 'Not set yet'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Preferred language</dt>
            <dd className="text-slate-900">
              {preferences ? languageLabel(preferences.preferredLanguage) : 'No preference row yet'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Time zone</dt>
            <dd className="text-slate-900">{preferences?.timezone ?? 'No preference row yet'}</dd>
          </div>
        </dl>
      </section>

      <EmptyState
        title="No study data yet"
        description="Uploaded PDFs, chapters and notes live under Documents. There is no syllabus, no question bank, no practice session and no exam simulation in this version. Nothing on this page is a score or a streak."
      />

      <section className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="text-base font-semibold text-slate-900">Planned, not started</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Paper I syllabus (Stage 2)</li>
          <li>Question bank and practice (next)</li>
          <li>Exam simulation and OMR (Stage 5)</li>
          <li>AI assistant (Stage 6)</li>
          <li>Current affairs (Stage 7)</li>
          <li>Progress and revision (Stage 8)</li>
          <li>Reminders (Stage 9)</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Paper II and Paper III stay empty until official PSC material is verified.
        </p>
      </section>
    </div>
  );
}
