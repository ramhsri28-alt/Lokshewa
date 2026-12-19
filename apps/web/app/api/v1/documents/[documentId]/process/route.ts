import { after } from 'next/server';
import { createOwnerAwareOcrEngine, processDocumentById } from '@modules/notes-intelligence';
import { getDocumentForUser, updateDocumentRow } from '@services/database/documents-repository';
import { processDocumentSchema } from '@shared/schemas/library';
import { statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/documents/:documentId/process
 * Queue a full processing run, a page range, or a retry of failed pages.
 * Returns at once; the document row carries the progress.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => ({}));
  const parsed = processDocumentSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { documentId } = await params;
  const document = await getDocumentForUser(auth.supabase, auth.user.id, documentId);
  if (document.error) {
    return jsonError(document.error.code, document.error.message, statusForError(document.error.code));
  }
  if (!document.data) return jsonError('not_found', 'That document was not found.', 404);
  if (!document.data.storagePath) {
    return jsonError(
      'conflict',
      'The original file was deleted, so it cannot be processed again. Extracted text and notes are kept.',
      409,
    );
  }
  if (document.data.status === 'processing') {
    return jsonError('conflict', 'This document is already being processed.', 409);
  }

  const queued = await updateDocumentRow(auth.supabase, auth.user.id, documentId, {
    status: 'queued',
    errorCode: null,
    errorMessage: null,
  });
  if (queued.error) {
    return jsonError(queued.error.code, queued.error.message, statusForError(queued.error.code));
  }

  const { supabase, user } = auth;
  const options = {
    pageStart: parsed.data.pageStart ?? null,
    pageEnd: parsed.data.pageEnd ?? null,
    retryFailedOnly: parsed.data.retryFailedOnly,
    autoSaveNotes: true,
    deps: { ocr: createOwnerAwareOcrEngine(supabase, user.id) },
  };
  after(async () => {
    await processDocumentById(supabase, user.id, documentId, options);
  });

  return noStore(jsonOk({ documentId, status: 'queued' }, 202));
}
