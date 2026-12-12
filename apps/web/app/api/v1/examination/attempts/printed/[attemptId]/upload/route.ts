import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { processPrintedUpload } from '@modules/omr/printed-service';
import { toGrayscale } from '@modules/omr/image';
import { OMR_LIMITS } from '@shared/constants/omr';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';
export const runtime = 'nodejs';

/** POST /api/v1/examination/attempts/printed/:attemptId/upload — file upload of one scanned page. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.includes('multipart/form-data')) {
      return jsonError('invalid_input', 'Send the scan as a file upload.', 400);
    }
    const form = await request.formData();
    const file = form.get('file');
    const pageRaw = form.get('expectedPage');
    if (!(file instanceof File)) return jsonError('invalid_input', 'Choose an image file first.', 400);
    if (file.size === 0) return jsonError('invalid_input', 'The file is empty.', 400);
    if (file.size > OMR_LIMITS.scanBytesMax) return jsonError('file_too_large', 'Image too large (max 10 MB).', 413);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      return jsonError('unsupported_format', 'Only PNG and JPEG images are accepted.', 415);
    }
    const expectedPage = pageRaw === null || pageRaw === '' ? undefined : Number(pageRaw);
    if (expectedPage !== undefined && (!Number.isInteger(expectedPage) || expectedPage < 1)) {
      return jsonError('invalid_input', 'The page number is not valid.', 400);
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    if (!meta.width || !meta.height) return jsonError('invalid_input', 'The image could not be read.', 400);
    if (meta.width * meta.height > OMR_LIMITS.sourcePixelsMax) {
      return jsonError('invalid_input', 'Image too large. Scan at about 150 to 300 DPI.', 400);
    }
    const decoded = await sharp(bytes)
      .greyscale()
      .resize({ width: OMR_LIMITS.workingWidthMax, withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const gray = toGrayscale(new Uint8Array(decoded.data), decoded.info.width, decoded.info.height, decoded.info.channels);

    const { attemptId } = await params;
    const result = await processPrintedUpload(supabase, user.id, attemptId, {
      gray,
      width: decoded.info.width,
      height: decoded.info.height,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      byteSize: file.size,
      mimeType: file.type,
      filename: file.name || 'scan.png',
    }, expectedPage);
    if (result.error) return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
    return noStore(jsonOk(result.data));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'Upload failed.', 500);
  }
}
