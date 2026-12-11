/** Honest empty state: says what is missing instead of showing fake data. */
export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-md border border-dashed border-slate-300 bg-white p-6 text-center">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <p className="mx-auto mt-2 max-w-prose text-sm text-slate-600">{description}</p>
    </div>
  );
}
