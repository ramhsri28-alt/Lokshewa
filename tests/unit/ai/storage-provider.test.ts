import { describe, expect, it } from 'vitest';
import {
  createMemoryObjectStorage,
  createObjectStorageFromEnv,
  objectPath,
  pathBelongsToOwner,
  unconfiguredObjectStorage,
} from '@services/storage/provider';

/**
 * The provider-independent object storage contract.
 *
 * No vendor is selected yet, so these tests cover the mock adapter and the
 * ownership rules every future adapter must keep.
 */

const OWNER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('object paths', () => {
  it('builds an owner-folder path', () => {
    expect(objectPath(OWNER, 'doc.pdf')).toBe(`${OWNER}/doc.pdf`);
  });

  it('refuses a key with a slash or a traversal', () => {
    expect(objectPath(OWNER, '../other/doc.pdf')).toBeNull();
    expect(objectPath(OWNER, 'sub/doc.pdf')).toBeNull();
    expect(objectPath('', 'doc.pdf')).toBeNull();
  });

  it('checks the owner folder', () => {
    expect(pathBelongsToOwner(`${OWNER}/doc.pdf`, OWNER)).toBe(true);
    expect(pathBelongsToOwner(`${OTHER}/doc.pdf`, OWNER)).toBe(false);
    expect(pathBelongsToOwner(`${OWNER}/doc.pdf`, OTHER)).toBe(false);
    expect(pathBelongsToOwner(`../${OWNER}/doc.pdf`, OWNER)).toBe(false);
    expect(pathBelongsToOwner(`${OWNER}/nested/doc.pdf`, OWNER)).toBe(false);
  });
});

describe('memory adapter', () => {
  it('uploads, downloads, links and deletes one object', async () => {
    const storage = createMemoryObjectStorage();
    const bytes = new TextEncoder().encode('study material');

    const uploaded = await storage.upload({ ownerId: OWNER, key: 'doc.txt' }, bytes);
    expect(uploaded.error).toBeNull();
    expect(uploaded.data?.path).toBe(`${OWNER}/doc.txt`);

    const downloaded = await storage.download({ ownerId: OWNER, key: 'doc.txt' });
    expect(downloaded.error).toBeNull();
    expect(new TextDecoder().decode(downloaded.data as Uint8Array)).toBe('study material');

    const access = await storage.signedAccess({ ownerId: OWNER, key: 'doc.txt' }, 60);
    expect(access.data?.url).toContain(`${OWNER}/doc.txt`);
    expect(access.data?.expiresAt).toBeTruthy();

    const removed = await storage.delete({ ownerId: OWNER, key: 'doc.txt' });
    expect(removed.error).toBeNull();
    expect((await storage.download({ ownerId: OWNER, key: 'doc.txt' })).error?.code).toBe('not_found');
  });

  it('refuses to overwrite an existing object', async () => {
    const storage = createMemoryObjectStorage();
    const bytes = new Uint8Array([1, 2, 3]);
    await storage.upload({ ownerId: OWNER, key: 'doc.pdf' }, bytes);
    const second = await storage.upload({ ownerId: OWNER, key: 'doc.pdf' }, bytes);
    expect(second.error?.code).toBe('conflict');
  });

  it('keeps another user out of the object', async () => {
    const storage = createMemoryObjectStorage();
    await storage.upload({ ownerId: OWNER, key: 'doc.pdf' }, new Uint8Array([1]));
    const asOther = await storage.download({ ownerId: OTHER, key: 'doc.pdf' });
    expect(asOther.error?.code).toBe('not_found');
    const signed = await storage.signedAccess({ ownerId: OTHER, key: 'doc.pdf' });
    expect(signed.error?.code).toBe('not_found');
  });

  it('is idempotent on delete', async () => {
    const storage = createMemoryObjectStorage();
    expect((await storage.delete({ ownerId: OWNER, key: 'missing.pdf' })).error).toBeNull();
  });
});

describe('provider selection', () => {
  it('is unconfigured by default and in production', () => {
    expect(createObjectStorageFromEnv({})).toBe(unconfiguredObjectStorage);
    expect(
      createObjectStorageFromEnv({ NODE_ENV: 'production', DOCUMENT_STORAGE_PROVIDER: 'memory' }),
    ).toBe(unconfiguredObjectStorage);
  });

  it('uses the mock adapter outside production when asked', () => {
    const storage = createObjectStorageFromEnv({
      NODE_ENV: 'development',
      DOCUMENT_STORAGE_PROVIDER: 'memory',
    });
    expect(storage.isMock).toBe(true);
    expect(storage.isConfigured()).toBe(true);
  });

  it('reports a clear error when no provider is configured', async () => {
    const result = await unconfiguredObjectStorage.upload(
      { ownerId: OWNER, key: 'doc.pdf' },
      new Uint8Array([1]),
    );
    expect(result.error?.code).toBe('storage_unavailable');
  });
});
