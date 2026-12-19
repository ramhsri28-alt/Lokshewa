'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ROUTES } from '@shared/constants/app';
import { Home, BookOpen, FileText, NotebookPen, Sparkles, Newspaper, MoreHorizontal, X } from 'lucide-react';

const MAIN_TABS = [
  { href: ROUTES.dashboard, label: 'Dashboard', icon: Home },
  { href: ROUTES.practice, label: 'Practice', icon: BookOpen },
  { href: ROUTES.documents, label: 'Documents', icon: FileText },
  { href: ROUTES.notes, label: 'Notes', icon: NotebookPen },
  { href: ROUTES.ai, label: 'AI', icon: Sparkles },
  { href: ROUTES.currentAffairs, label: 'News', icon: Newspaper },
] as const;

const MORE_ITEMS = [
  { href: ROUTES.search, label: 'Search' },
  { href: ROUTES.questions, label: 'Question Bank' },
  { href: ROUTES.omr, label: 'OMR Exam' },
  { href: ROUTES.settings, label: 'Settings' },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function MobileTabBar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/30" />
          <div className="absolute bottom-16 left-0 right-0 rounded-t-2xl border border-warm-border bg-warm-card p-4 shadow-lg" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="font-headline text-card-title text-ink-primary">More</p>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-full p-1 text-ink-secondary hover:bg-warm-pill">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex flex-col gap-1">
              {MORE_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-label-md text-ink-primary no-underline hover:bg-warm-pill"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      ) : null}

      <nav aria-label="Mobile navigation" className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-warm-border bg-warm-sidebar/95 px-2 py-2 md:hidden">
        {MAIN_TABS.map((tab) => {
          const active = isActive(pathname, tab.href);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-1 no-underline ${active ? 'text-accent-orange' : 'text-ink-secondary'}`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-medium">{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-ink-secondary"
        >
          <MoreHorizontal className="h-5 w-5" />
          <span className="text-[11px] font-medium">More</span>
        </button>
      </nav>
    </>
  );
}
