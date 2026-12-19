import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { getPreferences, getProfile } from '@services/database/profiles-repository';
import { APP_NAME, ROUTES } from '@shared/constants/app';
import { SignOutForm } from '@/components/auth/sign-out-form';
import { DashboardHome } from '@/components/dashboard/dashboard-home';
import { DashboardSidebar } from '@/components/dashboard/sidebar';
import { getDashboardStats } from '@/components/dashboard/dashboard-stats';
import { ConfigNotice } from '@/components/ui/config-notice';
import { getOptionalUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  let user = null;
  try {
    user = await getOptionalUser();
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const profile = user ? (await getProfile(supabase, user.id)).data : null;
  const preferences = user ? (await getPreferences(supabase, user.id)).data : null;
  const timezone = preferences?.timezone ?? 'Asia/Kathmandu';
  const stats = await getDashboardStats(user?.id ?? null, timezone);

  return (
    <div className="relative flex min-h-dvh bg-transparent">
      {/* Sidebar — collapses to a top strip on small screens */}
      <aside className="relative z-10 hidden w-60 shrink-0 p-4 md:block">
        <div className="flex h-full flex-col justify-between gap-5 rounded-2xl border border-warm-border bg-warm-sidebar/95 p-4 shadow-sm">
          <div className="flex flex-col gap-5">
            <Link href={ROUTES.dashboard} className="flex flex-col items-center gap-1.5 border-b border-warm-border pb-3 pt-2 text-center no-underline">
              <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-orange text-[24px] text-white shadow-sm">📖</span>
              <span className="font-headline text-card-title text-ink-primary">Lokshewa Desk</span>
              <span className="text-label-sm text-ink-secondary">Prepare • Practice • Excel</span>
            </Link>
            <DashboardSidebar />
          </div>
          <div className="flex flex-col gap-3 pt-4">
            <div className="rounded-xl border border-warm-border bg-accent-peach/50 p-3 text-center">
              <p className="font-headline text-label-md font-bold text-ink-primary">Dream Big...</p>
              <p className="font-headline text-label-sm font-bold text-ink-primary">Crack Lokshewa!</p>
            </div>
            <div className="flex flex-col items-center gap-1 rounded-xl border border-warm-border bg-warm-pill px-3 py-2 text-center">
              <div className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-status-emerald" />
                <span className="text-label-sm font-semibold text-ink-primary">Online</span>
              </div>
              <span className="text-label-sm text-ink-secondary">Always here to help!</span>
            </div>
            <div className="[&_button]:w-full">
              <SignOutForm />
            </div>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col gap-5 p-5 pl-2 md:max-w-[1040px]">
        {/* Mobile nav strip */}
        <nav aria-label="Main navigation" className="flex gap-2 overflow-x-auto pb-1 md:hidden">
          {[
            { href: ROUTES.dashboard, label: 'Dashboard' },
            { href: ROUTES.practice, label: 'Practice' },
            { href: ROUTES.omr, label: 'OMR' },
            { href: ROUTES.questions, label: 'Questions' },
            { href: ROUTES.documents, label: 'Notes & PDFs' },
            { href: ROUTES.currentAffairs, label: 'Current Affairs' },
            { href: ROUTES.ai, label: 'AI' },
            { href: ROUTES.settings, label: 'Settings' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-full border border-warm-border bg-warm-sidebar/95 px-3 py-1.5 text-label-sm font-semibold text-ink-primary no-underline"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <DashboardHome
          displayName={profile?.displayName ?? null}
          email={user?.email ?? null}
          timezone={timezone}
          stats={stats}
          timeZone={timezone}
        />

        <p className="sr-only">{APP_NAME} — personal study project. Not an official PSC service.</p>
      </div>
    </div>
  );
}
