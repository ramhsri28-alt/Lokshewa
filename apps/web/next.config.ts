import path from 'node:path';
import type { NextConfig } from 'next';

// The Next.js app lives in apps/web, but it imports code from the repository
// root (`shared/`, `services/`, `modules/`). Tell Next.js and the file tracer
// where the real project root is.
const repoRoot = path.resolve(process.cwd(), '../..');

const isDev = process.env.NODE_ENV === 'development';

// Basic security headers. The Content-Security-Policy is deliberately simple:
// Next.js injects inline bootstrap scripts, so a nonce-less policy needs
// 'unsafe-inline'. Tighten this when the final UI ships (Stage 10).
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    // camera=(self) allows only this origin to open the camera (printed-OMR
    // scan capture). Microphone, geolocation and payment stay denied.
    value: 'camera=(self), microphone=(), geolocation=(), payment=()',
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // PDF text extraction uses pdf.js inside a route handler. Keep it out of the
  // client bundle and let the server require it at runtime.
  serverExternalPackages: ['unpdf'],
  outputFileTracingRoot: repoRoot,
  turbopack: {
    root: repoRoot,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
