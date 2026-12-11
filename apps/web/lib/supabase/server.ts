import { cookies } from 'next/headers';
import { createServerSupabaseClientWithCookies } from '@services/database/supabase-clients';

/**
 * Server-side Supabase client for Server Components, Server Actions and Route
 * Handlers. The cookie adapter is the only Next.js-aware part; the factory and
 * the rest of the service layer stay framework-free.
 *
 * Server Components cannot write cookies. The proxy refreshes the session and
 * writes the new cookies, so a write failure here is ignored on purpose.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerSupabaseClientWithCookies({
    getAll() {
      return cookieStore.getAll();
    },
    setAll(cookiesToSet) {
      try {
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, options as Parameters<typeof cookieStore.set>[2]);
        }
      } catch {
        // Called from a Server Component. The proxy writes the cookies instead.
      }
    },
  });
}
