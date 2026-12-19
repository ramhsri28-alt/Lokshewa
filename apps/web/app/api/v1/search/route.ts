import { NextRequest, NextResponse } from 'next/server';
import { getOptionalUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { searchUserContent } from '@services/database/search';

export async function GET(request: NextRequest) {
  try {
    const user = await getOptionalUser();
    if (!user) return NextResponse.json({ error: { message: 'Sign in to search.' } }, { status: 401 });

    const q = request.nextUrl.searchParams.get('q') ?? '';
    const supabase = await createServerSupabaseClient();
    const result = await searchUserContent(supabase, user.id, q);
    if (result.error) {
      return NextResponse.json({ error: { message: result.error.message } }, { status: 400 });
    }
    return NextResponse.json({ data: result.data ?? [] });
  } catch {
    return NextResponse.json({ error: { message: 'Search failed.' } }, { status: 500 });
  }
}
