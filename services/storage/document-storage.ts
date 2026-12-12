import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { DOCUMENT_BUCKET, LIBRARY_LIMITS } from '../../shared/constants/library';

/**
 * Private file storage.
 *
 * One private bucket. Objects live under `<userId>/<documentId>.<ext>`, and the
 * bucket policy compares the first path segment with the signed-in user id. No
 * public URL is ever produced; a short-lived signed link is issued only after
 * the caller has checked ownership.
 */

export interface DocumentStorage {
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<ApiResult<{ path: string }>>;
  download(path: string): Promise<ApiResult<Uint8Array>>;
  remove(path: string): Promise<ApiResult<void>>;
  signedUrl(path: string): Promise<ApiResult<string>>;
}

function storageError(message: string): { code: 'storage_unavailable'; message: string } {
  return { code: 'storage_unavailable', message };
}

export function createSupabaseDocumentStorage(client: SupabaseClient): DocumentStorage {
  const bucket = client.storage.from(DOCUMENT_BUCKET);

  return {
    async upload(path, bytes, contentType) {
      const body = new Blob([new Uint8Array(bytes)], { type: contentType });
      const { error } = await bucket.upload(path, body, {
        contentType,
        upsert: false,
        cacheControl: '0',
      });
      if (error) {
        const message = /already exists/i.test(error.message)
          ? 'A file already exists for this document.'
          : 'The file could not be stored.';
        return { data: null, error: storageError(message) };
      }
      return { data: { path }, error: null };
    },

    async download(path) {
      const { data, error } = await bucket.download(path);
      if (error || !data) {
        return {
          data: null,
          error: error && /not found/i.test(error.message)
            ? { code: 'not_found', message: 'The original file is no longer in storage.' }
            : storageError('The original file could not be read from storage.'),
        };
      }
      return { data: new Uint8Array(await data.arrayBuffer()), error: null };
    },

    async remove(path) {
      const { error } = await bucket.remove([path]);
      if (error) return { data: null, error: storageError('The stored file could not be removed.') };
      return { data: undefined, error: null };
    },

    async signedUrl(path) {
      const { data, error } = await bucket.createSignedUrl(
        path,
        LIBRARY_LIMITS.signedUrlTtlSeconds,
      );
      if (error || !data?.signedUrl) {
        return { data: null, error: storageError('A private file link could not be created.') };
      }
      return { data: data.signedUrl, error: null };
    },
  };
}

/** A storage path is accepted only when it is `<uuid>/<uuid>.<ext>`. */
export function isSafeStoragePath(path: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|txt)$/i.test(
    path,
  );
}

/** The path must belong to the signed-in user's folder. */
export function pathBelongsToUser(path: string, userId: string): boolean {
  return isSafeStoragePath(path) && path.split('/')[0]?.toLowerCase() === userId.toLowerCase();
}
