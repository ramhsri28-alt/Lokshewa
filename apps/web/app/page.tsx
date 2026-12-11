import Link from 'next/link';
import { APP_NAME, ROUTES } from '@shared/constants/app';

export default function HomePage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-900">{APP_NAME}</h1>
      <p className="text-sm leading-6 text-slate-700">
        A personal study workspace for the Nepal Public Service Commission Nayab Subba
        examination. It is not an official PSC service.
      </p>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">What exists today</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>Account creation and sign-in with email and password.</li>
          <li>Optional Google sign-in, when it is configured.</li>
          <li>Profile and preference settings, stored per user.</li>
        </ul>
      </div>

      <div className="rounded-md border border-amber-200 bg-amber-50 p-4">
        <h2 className="text-base font-semibold text-slate-900">What does not exist yet</h2>
        <p className="mt-1 text-sm text-slate-700">
          There is no syllabus, no questions, no practice, no exam simulation, no notes and no
          PDF tools. Those modules are built in later stages. Nothing here shows fake progress.
        </p>
      </div>

      <nav className="flex flex-wrap gap-3 text-sm">
        <Link
          href={ROUTES.login}
          className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white no-underline"
        >
          Sign in
        </Link>
        <Link
          href={ROUTES.signup}
          className="rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-900 no-underline"
        >
          Create an account
        </Link>
      </nav>
    </div>
  );
}
