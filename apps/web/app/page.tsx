import Link from 'next/link';
import { APP_NAME, ROUTES } from '@shared/constants/app';
import { Camera, NotebookPen, Target, Newspaper, ArrowRight } from 'lucide-react';

const FEATURES = [
  { title: 'Photo to notes with OCR', text: 'Snap a page. Get clean text and notes.', icon: Camera },
  { title: 'AI bullet notes and chat', text: 'Ask the AI to rewrite or shorten a note.', icon: NotebookPen },
  { title: 'MCQ practice and OMR exam', text: 'Practice questions and run a full exam.', icon: Target },
  { title: 'Current affairs', text: 'Daily news briefs for the exam.', icon: Newspaper },
];

const STEPS = [
  'Upload a photo or PDF of your study material.',
  'Read the extracted text and ask the AI to make notes.',
  'Practice MCQs and track your progress.',
];

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-10 px-4 py-8 sm:px-6">
      <header className="flex items-center justify-between">
        <span className="font-headline text-xl font-bold text-ink-primary">{APP_NAME}</span>
        <Link
          href={ROUTES.login}
          className="rounded-full border border-warm-border bg-warm-sidebar px-4 py-2 text-label-md font-semibold text-ink-primary no-underline hover:bg-warm-pill"
        >
          Sign in
        </Link>
      </header>

      <section className="rounded-3xl border border-warm-border bg-warm-card p-6 shadow-sm sm:p-10">
        <p className="text-label-sm font-semibold uppercase tracking-wide text-accent-orange">Nepal PSC Nayab Subba prep</p>
        <h1 className="mt-2 font-headline text-3xl font-bold text-ink-primary sm:text-4xl">
          Study smarter for Loksewa with notes, practice and AI.
        </h1>
        <p className="mt-3 max-w-2xl text-body-md text-ink-secondary">
          Upload photos or PDFs, turn them into notes, practice MCQs, and chat with your notes. All in one place.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={ROUTES.signup}
            className="inline-flex items-center gap-2 rounded-full bg-accent-orange px-6 py-3 text-label-md font-semibold text-white no-underline shadow-sm hover:bg-accent-orange-hover"
          >
            Start studying <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={ROUTES.login}
            className="inline-flex items-center rounded-full border border-warm-border bg-warm-sidebar px-6 py-3 text-label-md font-semibold text-ink-primary no-underline hover:bg-warm-pill"
          >
            Sign in
          </Link>
        </div>
      </section>

      <section aria-label="Features" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <article key={feature.title} className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-peach text-accent-orange">
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="mt-3 font-headline text-card-title text-ink-primary">{feature.title}</h2>
              <p className="mt-1 text-body-md text-ink-secondary">{feature.text}</p>
            </article>
          );
        })}
      </section>

      <section aria-label="How it works" className="rounded-2xl border border-warm-border bg-warm-card p-6 shadow-sm">
        <h2 className="font-headline text-card-title text-ink-primary">How it works</h2>
        <ol className="mt-3 space-y-2">
          {STEPS.map((step, index) => (
            <li key={step} className="flex items-start gap-3 text-body-md text-ink-secondary">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-orange text-xs font-bold text-white">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      <footer className="text-center text-label-sm text-ink-secondary">
        Personal study project. Not an official PSC service.
      </footer>
    </main>
  );
}
