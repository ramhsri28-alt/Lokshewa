import { redirect } from 'next/navigation';
import { getSignedInUser } from '@services/authentication/session';
import { ROUTES } from '@shared/constants/app';
import type { SignedInUser } from '@shared/types/profile';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * Page-level guard. Resolves the user from the verified session, never from a
 * value the browser sent. A signed-out visitor is redirected to the sign-in page
 * with a safe `next` path.
 */
export async function requireUser(currentPath: string): Promise<SignedInUser> {
  const supabase = await createServerSupabaseClient();
  const user = await getSignedInUser(supabase);
  if (!user) {
    redirect(`${ROUTES.login}?next=${encodeURIComponent(currentPath)}`);
  }
  return user;
}

/** Same guard, but returns null instead of redirecting. */
export async function getOptionalUser(): Promise<SignedInUser | null> {
  const supabase = await createServerSupabaseClient();
  return getSignedInUser(supabase);
}
