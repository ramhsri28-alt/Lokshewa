import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { generatePrintedPdf } from '@modules/omr/printed-service';
import { NextResponse } from 'next/server';
import { jsonError, statusForError } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/** POST /api/v1/examination/attempts/printed/:attemptId/pdf — download the printable sheet. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const { attemptId } = await params;
    const result = await generatePrintedPdf(supabase, user.id, attemptId);
    if (result.error) return jsonError(result.error.code, result.error.message, statusForError(result.error.code));

    return new NextResponse(Buffer.from(result.data!.pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="omr-${attemptId}.pdf"`,
        'Cache-Control': 'no-store',
        'X-Omr-Sheet-Id': result.data!.sheet.id,
        'X-Omr-Page-Count': String(result.data!.pageCount),
      },
    });
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'PDF generation failed.', 500);
  }
}
