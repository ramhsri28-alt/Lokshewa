export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="rounded-md border border-slate-200 bg-white p-5 sm:p-6">{children}</div>
    </div>
  );
}
