import Link from 'next/link';
import { APP_NAME, ROUTES } from '@shared/constants/app';

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <h1 className="font-headline text-2xl font-bold text-ink-primary">{APP_NAME}</h1>
      <p className="text-sm leading-6 text-ink-secondary">
        A personal study workspace for the Nepal Public Service Commission Nayab Subba
        examination. It is not an official PSC service.
      </p>

      <div className="rounded-2xl border border-warm-border bg-warm-card p-4 shadow-sm">
        <h2 className="font-headline text-base font-bold text-ink-primary">What exists today</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
          <li>Account creation and sign-in with email and password.</li>
          <li>Optional Google sign-in, when it is configured.</li>
          <li>Profile and preference settings, stored per user.</li>
        </ul>
      </div>

      <div className="rounded-2xl border border-warm-border bg-warm-card p-4 shadow-sm">
        <h2 className="font-headline text-base font-bold text-ink-primary">What does not exist yet</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          There is no syllabus, no questions, no practice, no exam simulation, no notes and no
          PDF tools. Those modules are built in later stages. Nothing here shows fake progress.
        </p>
      </div>

      <nav className="flex flex-wrap gap-3 text-sm">
        <Link
          href={ROUTES.login}
          className="rounded-full bg-accent-orange px-4 py-2 font-medium text-white no-underline hover:bg-accent-orange-hover"
        >
          Sign in
        </Link>
        <Link
          href={ROUTES.signup}
          className="rounded-full border border-warm-border bg-warm-sidebar px-4 py-2 font-medium text-ink-primary no-underline hover:bg-warm-pill"
        >
          Create an account
        </Link>
      </nav>
      <p className="text-xs text-ink-secondary">Personal study project. Not an official PSC service.</p>
    </main>
  );
}
