import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { searchUserContent } from '@services/database/search';
import { ROUTES } from '@shared/constants/app';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Search' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const params = await searchParams;
  const q = params.q ?? '';

  let user;
  try {
    user = await requireUser(ROUTES.search ?? '/search');
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await searchUserContent(supabase, user.id, q);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-ink-primary">Search</h1>
      <form action="/search" method="get" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search notes, documents, OCR text"
          className="flex-1 rounded-md border border-warm-border bg-warm-card px-3 py-2 text-body-md text-ink-primary"
        />
        <button type="submit" className="rounded-md bg-accent-orange px-4 py-2 text-label-md font-semibold text-white">
          Search
        </button>
      </form>
      {result.error ? (
        <p className="text-body-md text-red-700">{result.error.message}</p>
      ) : (result.data ?? []).length === 0 ? (
        <p className="text-body-md text-ink-secondary">{q ? 'No results.' : 'Type at least 2 characters.'}</p>
      ) : (
        <ul className="space-y-3">
          {(result.data ?? []).map((item, index) => (
            <li key={`${item.type}-${item.id}-${index}`} className="rounded-md border border-warm-border bg-warm-card p-3">
              <Link href={item.href} className="font-medium text-ink-primary no-underline hover:underline">
                {item.title}
              </Link>
              <p className="mt-1 text-xs uppercase text-ink-secondary">{item.type}</p>
              <p className="mt-1 text-body-md text-ink-secondary">{item.snippet}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
