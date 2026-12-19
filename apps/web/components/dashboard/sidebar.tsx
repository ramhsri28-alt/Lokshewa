'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ROUTES } from '@shared/constants/app';
import { Home, BookOpen, ScanLine, Library, FileText, Newspaper, Sparkles, Settings } from 'lucide-react';

const NAV = [
  { href: ROUTES.dashboard, label: 'Dashboard', icon: Home },
  { href: ROUTES.practice, label: 'MCQ Practice', icon: BookOpen },
  { href: ROUTES.omr, label: 'OMR Exam', icon: ScanLine },
  { href: ROUTES.questions, label: 'Question Bank', icon: Library },
  { href: ROUTES.documents, label: 'Notes & PDFs', icon: FileText },
  { href: ROUTES.currentAffairs, label: 'Current Affairs', icon: Newspaper },
  { href: ROUTES.ai, label: 'AI Assistant', icon: Sparkles },
  { href: ROUTES.settings, label: 'Settings', icon: Settings },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === ROUTES.dashboard) return pathname === href || pathname.startsWith(`${href}/`);
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Real link destinations (same pages the old dashboard linked to). */
export function DashboardSidebar() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'flex items-center gap-3 rounded-xl bg-accent-orange px-3.5 py-2.5 text-label-md font-semibold text-white shadow-sm no-underline'
                : 'flex items-center gap-3 rounded-xl px-3.5 py-2 text-label-md text-ink-primary no-underline transition-colors hover:bg-warm-pill'
            }
          >
            <span aria-hidden="true" className="w-5 text-center"><Icon className="h-4 w-4" /></span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
