import { describe, expect, it } from 'vitest';
import {
  createSource,
  listSourcesForManagement,
  reorderSources,
  updateSource,
} from '@modules/current-affairs/source-service';
import { listNewsSources } from '@services/database/news-repository';
import { asUser, createNewsFake, makeSource, OWNER_ID, OTHER_USER_ID } from './fake-news-supabase';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

function fakeWithSources() {
  return createNewsFake({
    news_sources: [
      makeSource({ id: S1, name: 'First', feedUrl: 'https://one.example/feed', priority: 20 }),
      makeSource({ id: S2, name: 'Second', feedUrl: 'https://two.example/feed', priority: 10 }),
    ],
  });
}

describe('source management authorization', () => {
  it('lets the owner list, create, edit, reorder and archive', async () => {
    const fake = fakeWithSources();
    const supabase = asUser(fake, OWNER_ID);

    const listed = await listSourcesForManagement(supabase);
    expect(listed.data).toHaveLength(2);

    const created = await createSource(supabase, {
      name: 'New Source',
      feedUrl: 'https://new.example/feed',
      language: 'en',
      region: 'international',
      sourceType: 'news',
    });
    expect(created.error).toBeNull();
    expect(created.data?.status).toBe('disabled');

    const edited = await updateSource(supabase, created.data!.id, { name: 'Renamed Source', status: 'enabled' });
    expect(edited.data?.name).toBe('Renamed Source');
    expect(edited.data?.status).toBe('enabled');

    const reordered = await reorderSources(supabase, [S2, S1]);
    expect(reordered.data?.map((s) => s.id)).toEqual(expect.arrayContaining([S2, S1]));
    const byId = new Map((reordered.data ?? []).map((s) => [s.id, s]));
    expect(byId.get(S2)!.priority).toBeLessThan(byId.get(S1)!.priority);

    const archived = await updateSource(supabase, S1, { status: 'archived' });
    expect(archived.data?.status).toBe('archived');
  });

  it('refuses every write for a normal signed-in user', async () => {
    const fake = fakeWithSources();
    const supabase = asUser(fake, OTHER_USER_ID);

    const listed = await listSourcesForManagement(supabase);
    expect(listed.error?.code).toBe('forbidden');

    const created = await createSource(supabase, {
      name: 'Sneaky Source',
      feedUrl: 'https://sneaky.example/feed',
      language: 'en',
      region: 'international',
      sourceType: 'news',
    });
    expect(created.error?.code).toBe('forbidden');

    const edited = await updateSource(supabase, S1, { status: 'disabled' });
    expect(edited.error?.code).toBe('forbidden');

    const reordered = await reorderSources(supabase, [S2, S1]);
    expect(reordered.error?.code).toBe('forbidden');

    // Nothing changed.
    const stillThere = await listNewsSources(supabase, { includeArchived: true });
    expect(stillThere.data).toHaveLength(2);
    expect(stillThere.data?.find((s) => s.id === S1)?.status).toBe('enabled');
  });

  it('refuses a duplicate feed address', async () => {
    const fake = fakeWithSources();
    const supabase = asUser(fake, OWNER_ID);
    const dup = await createSource(supabase, {
      name: 'Copy',
      feedUrl: 'https://one.example/feed',
      language: 'en',
      region: 'international',
      sourceType: 'news',
    });
    expect(dup.error?.code).toBe('conflict');
  });

  it('refuses unsafe feed addresses', async () => {
    const fake = fakeWithSources();
    const supabase = asUser(fake, OWNER_ID);
    for (const feedUrl of [
      'http://127.0.0.1/feed',
      'http://localhost/feed',
      'file:///etc/passwd',
      'https://user:pass@example.com/feed',
    ]) {
      const result = await createSource(supabase, {
        name: 'Bad Source',
        feedUrl,
        language: 'en',
        region: 'international',
        sourceType: 'news',
      });
      expect(result.error?.code, feedUrl).toBe('invalid_input');
    }
  });

  it('normalises a feed address before saving', async () => {
    const fake = fakeWithSources();
    const supabase = asUser(fake, OWNER_ID);
    const created = await createSource(supabase, {
      name: 'Tracked',
      feedUrl: 'https://EXAMPLE.com/Feed?utm_source=feed',
      language: 'en',
      region: 'international',
      sourceType: 'news',
    });
    expect(created.data?.feedUrl).toBe('https://example.com/Feed');
  });

  it('returns not_found for a missing source', async () => {
    const fake = fakeWithSources();
    const supabase = asUser(fake, OWNER_ID);
    const result = await updateSource(supabase, '99999999-9999-4999-8999-999999999999', { name: 'Nope' });
    expect(result.error?.code).toBe('not_found');
  });
});
