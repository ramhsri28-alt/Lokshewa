import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { getAiOwnerSettings } from '@services/database/ai-settings-repository';
import { isAppOwner } from '@services/database/news-repository';
import { getPreferences, getProfile } from '@services/database/profiles-repository';
import { DEFAULT_LANGUAGE, DEFAULT_TIMEZONE, ROUTES } from '@shared/constants/app';
import { SignOutForm } from '@/components/auth/sign-out-form';
import { AiProviderForm } from '@/components/settings/ai-provider-form';
import { SettingsForm } from '@/components/settings/settings-form';
import { OnboardingCard } from '@/components/dashboard/onboarding-card';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  let user;
  try {
    user = await requireUser(ROUTES.settings);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [profileResult, preferencesResult, ownerResult, aiSettingsResult] = await Promise.all([
    getProfile(supabase, user.id),
    getPreferences(supabase, user.id),
    isAppOwner(supabase),
    getAiOwnerSettings(supabase, user.id),
  ]);
  const profile = profileResult.data;
  const preferences = preferencesResult.data;
  const isOwner = ownerResult.data === true;
  const aiSettings = aiSettingsResult.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your display name and study preferences. Only your account can read or change them.
        </p>
      </div>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Account</h2>
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="text-slate-900">{user.email ?? 'Not available'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Account ID</dt>
            <dd className="break-all font-mono text-xs text-slate-700">{user.id}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">
          To change the email address or delete the account, use the Supabase dashboard. Those
          steps are manual in Stage 1.
        </p>
      </section>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Profile and preferences</h2>
        <div className="mt-3">
          <SettingsForm
            displayName={profile?.displayName ?? ''}
            preferredLanguage={preferences?.preferredLanguage ?? DEFAULT_LANGUAGE}
            timezone={preferences?.timezone ?? DEFAULT_TIMEZONE}
            themePreference={preferences?.themePreference ?? 'system'}
          />
        </div>
      </section>

      {isOwner ? (
        <section className="rounded-md border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold text-slate-900">AI provider (owner only)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Pick a provider, paste its API key, then load and choose a model. The AI will use
            your choice at once. You do not need to add secrets in Vercel for this.
          </p>
          <div className="mt-3">
            <AiProviderForm
              baseUrl={aiSettings?.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta/openai'}
              model={aiSettings?.model ?? ''}
              hasKey={Boolean(aiSettings?.apiKey)}
              updatedAt={aiSettings?.updatedAt ?? null}
            />
          </div>
        </section>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Study plan (onboarding)</h2>
        <p className="mt-1 text-sm text-slate-600">Change your exam date, study hours and daily target.</p>
        <div className="mt-3">
          <OnboardingCard
            examDate={preferences?.examDate ?? null}
            studyHoursPerDay={preferences?.studyHoursPerDay ?? null}
            dailyQuestionTarget={preferences?.dailyQuestionTarget ?? null}
            preferredLanguage={preferences?.preferredLanguage ?? DEFAULT_LANGUAGE}
          />
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Link href={ROUTES.dashboard} className="text-sm">
          Back to dashboard
        </Link>
        <SignOutForm />
      </div>
    </div>
  );
}
