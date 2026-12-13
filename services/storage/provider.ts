import type { ApiResult } from '../../shared/types/api';
import type { StorageAccess, StorageObjectRef } from '../../shared/types/ai';

/**
 * Provider-independent object storage.
 *
 * The project has not chosen a production storage vendor. This module defines
 * the only surface the document library needs, plus a mock adapter for tests.
 * No vendor SDK is imported here, and no local folder is used as storage.
 *
 * Rules:
 * - A key is always `<ownerId>/<objectKey>`. A caller cannot address another
 *   owner's object, and the adapter refuses a key that escapes the folder.
 * - `delete` is idempotent.
 * - `signedAccess` issues a short-lived link only after the caller has already
 *   checked ownership of the document row.
 */

export interface ObjectStorageProvider {
  readonly id: string;
  /** Local test adapter. It must never be selected in production. */
  readonly isMock: boolean;
  isConfigured(): boolean;
  upload(ref: StorageObjectRef, bytes: Uint8Array): Promise<ApiResult<{ path: string }>>;
  download(ref: StorageObjectRef): Promise<ApiResult<Uint8Array>>;
  delete(ref: StorageObjectRef): Promise<ApiResult<void>>;
  signedAccess(ref: StorageObjectRef, ttlSeconds?: number): Promise<ApiResult<StorageAccess>>;
}

const SAFE_SEGMENT = /^[A-Za-z0-9._-]{1,200}$/;

export function objectPath(ownerId: string, key: string): string | null {
  if (!SAFE_SEGMENT.test(ownerId)) return null;
  if (!SAFE_SEGMENT.test(key)) return null;
  if (key.includes('..')) return null;
  return `${ownerId}/${key}`;
}

/** True when the path belongs to the owner and holds no traversal segment. */
export function pathBelongsToOwner(path: string, ownerId: string): boolean {
  if (path.includes('..') || path.startsWith('/')) return false;
  const parts = path.split('/');
  return parts.length === 2 && parts[0] === ownerId && SAFE_SEGMENT.test(parts[1] ?? '');
}

function notConfigured(): ApiResult<never> {
  return {
    data: null,
    error: {
      code: 'storage_unavailable',
      message: 'No object storage provider is configured. Original files cannot be stored yet.',
    },
  };
}

/** The honest default until a provider is approved. */
export const unconfiguredObjectStorage: ObjectStorageProvider = {
  id: 'none',
  isMock: false,
  isConfigured: () => false,
  upload: async () => notConfigured(),
  download: async () => notConfigured(),
  delete: async () => notConfigured(),
  signedAccess: async () => notConfigured(),
};

/** In-memory adapter for tests and local work. Never production storage. */
export function createMemoryObjectStorage(): ObjectStorageProvider {
  const objects = new Map<string, Uint8Array>();

  return {
    id: 'memory',
    isMock: true,
    isConfigured: () => true,

    async upload(ref, bytes) {
      const path = objectPath(ref.ownerId, ref.key);
      if (!path) {
        return { data: null, error: { code: 'invalid_input', message: 'The storage key is not safe.' } };
      }
      if (objects.has(path)) {
        return {
          data: null,
          error: { code: 'conflict', message: 'A file already exists for this document.' },
        };
      }
      objects.set(path, new Uint8Array(bytes));
      return { data: { path }, error: null };
    },

    async download(ref) {
      const path = objectPath(ref.ownerId, ref.key);
      if (!path || !objects.has(path)) {
        return { data: null, error: { code: 'not_found', message: 'The file was not found.' } };
      }
      return { data: new Uint8Array(objects.get(path) as Uint8Array), error: null };
    },

    async delete(ref) {
      const path = objectPath(ref.ownerId, ref.key);
      if (!path) {
        return { data: null, error: { code: 'invalid_input', message: 'The storage key is not safe.' } };
      }
      objects.delete(path);
      return { data: undefined, error: null };
    },

    async signedAccess(ref, ttlSeconds = 120) {
      const path = objectPath(ref.ownerId, ref.key);
      if (!path || !objects.has(path)) {
        return { data: null, error: { code: 'not_found', message: 'The file was not found.' } };
      }
      const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
      return {
        data: { url: `memory://${path}?expires=${expiresAt}`, expiresAt },
        error: null,
      };
    },
  };
}

export type StorageEnvSource = Record<string, string | undefined>;

/**
 * Choose an adapter from configuration. Only `memory` is accepted today, and
 * never in production. A production vendor is selected only after approval.
 */
export function createObjectStorageFromEnv(
  source: StorageEnvSource = process.env,
): ObjectStorageProvider {
  const requested = (source.DOCUMENT_STORAGE_PROVIDER ?? 'none').trim().toLowerCase();
  const isProduction = (source.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  if (requested === 'memory' && !isProduction) return createMemoryObjectStorage();
  return unconfiguredObjectStorage;
}
