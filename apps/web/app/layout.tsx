import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';
import { APP_NAME } from '@shared/constants/app';

export const metadata: Metadata = {
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description: 'Personal preparation workspace for the Nepal PSC Nayab Subba examination.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-full antialiased">
        <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 py-6 sm:px-6">
          <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <Link href="/" className="text-lg font-semibold text-slate-900 no-underline">
              {APP_NAME}
            </Link>
            <span className="text-xs text-slate-500">Nepal PSC · Nayab Subba</span>
          </header>
          <main className="flex-1">{children}</main>
          <footer className="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-500">
            Personal study project. Not an official PSC service.
          </footer>
        </div>
      </body>
    </html>
  );
}
