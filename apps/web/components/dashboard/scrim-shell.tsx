import type { ReactNode } from 'react';

/**
 * Scenic shell for signed-in pages.
 *
 * The warm gradient stays under the page at all times. The photo is only a
 * soft layer on wide screens and only the dashboard adds it, so pages like
 * Settings stay clean and fast.
 */
export function ScenicShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh bg-warm-canvas">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_70%_45%_at_85%_0%,rgba(253,225,195,0.9),transparent_65%),radial-gradient(ellipse_60%_40%_at_8%_100%,rgba(253,235,214,0.7),transparent_60%)]" />
      {children}
    </div>
  );
}
