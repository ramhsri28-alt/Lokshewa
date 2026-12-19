import type { Metadata, Viewport } from 'next';
import { ScenicShell } from '@/components/dashboard/scrim-shell';
import './globals.css';
import { APP_NAME } from '@shared/constants/app';
import { getSignedInUser } from '@services/authentication/session';
import { getPreferences } from '@services/database/profiles-repository';
import { createServerSupabaseClient } from '@/lib/supabase/server';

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

const fontLinks = [
  'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&family=Red+Hat+Mono:wght@500;600&display=swap',
];

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let themePreference = 'system';
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (user) {
      const prefs = await getPreferences(supabase, user.id);
      themePreference = prefs.data?.themePreference ?? 'system';
    }
  } catch {
    themePreference = 'system';
  }
  const initialClass = themePreference === 'dark' ? 'dark' : '';
  const themeScript = `(function(){try{var t=${JSON.stringify(themePreference)};if(t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;
  return (
    <html lang="en" className={initialClass} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {fontLinks.map((href) => (
          <link key={href} rel="preconnect" href="https://fonts.googleapis.com" />
        ))}
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {fontLinks.map((href) => (
          <link key={href} href={href} rel="stylesheet" />
        ))}
      </head>
      <body className="min-h-full antialiased">
        <ScenicShell>{children}</ScenicShell>
      </body>
    </html>
  );
}
