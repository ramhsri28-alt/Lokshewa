import type { Metadata, Viewport } from 'next';
import { ScenicShell } from '@/components/dashboard/scrim-shell';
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

const fontLinks = [
  'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&family=Red+Hat+Mono:wght@500;600&display=swap',
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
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
