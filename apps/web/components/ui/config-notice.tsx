/** Shown when Supabase environment values are missing or invalid. */
export function ConfigNotice() {
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-slate-800">
      <h1 className="text-base font-semibold">Supabase is not configured</h1>
      <p className="mt-2">
        Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
        <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to{' '}
        <code>apps/web/.env.local</code>, then restart the development server.
      </p>
      <p className="mt-2">The setup steps are in docs/setup/local-development.md.</p>
    </div>
  );
}
