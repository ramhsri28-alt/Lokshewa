import { describe, expect, it } from 'vitest';
import { clusterArticles, isSameStory, tokenizeTitle } from '@modules/current-affairs/cluster';

const base = {
  language: 'en' as const,
  publishedAt: '2026-12-13T08:00:00.000Z',
};

describe('tokenizeTitle', () => {
  it('keeps meaningful words and drops stop words', () => {
    const tokens = tokenizeTitle('The Nepal parliament passes the new budget after a long debate');
    expect(tokens).toContain('parliament');
    expect(tokens).toContain('budget');
    expect(tokens).not.toContain('the');
  });

  it('keeps Nepali words', () => {
    const tokens = tokenizeTitle('प्रतिनिधि सभामा बजेटमाथि छलफल जारी');
    expect(tokens.length).toBeGreaterThan(0);
  });
});

describe('isSameStory', () => {
  it('merges near-identical English headlines about the same event', () => {
    const a = { ...base, id: 'a', title: 'Nepal parliament passes annual budget bill after debate', canonicalUrl: 'https://a.example/1' };
    const b = { ...base, id: 'b', title: 'Nepal parliament passes annual budget bill amid debate', canonicalUrl: 'https://b.example/2' };
    expect(isSameStory(a, b)).toBe(true);
  });

  it('does not merge different stories that share common words', () => {
    const a = { ...base, id: 'a', title: 'Nepal parliament passes annual budget bill', canonicalUrl: 'https://a.example/1' };
    const b = { ...base, id: 'b', title: 'Nepal football team wins regional championship trophy', canonicalUrl: 'https://b.example/2' };
    expect(isSameStory(a, b)).toBe(false);
  });

  it('does not merge across languages on title alone', () => {
    const a = { ...base, id: 'a', title: 'Nepal parliament passes annual budget bill', canonicalUrl: 'https://a.example/1' };
    const b = { ...base, language: 'ne' as const, id: 'b', title: 'नेपाल संसदले वार्षिक बजेट विधेयक पारित गर्यो', canonicalUrl: 'https://b.example/2' };
    expect(isSameStory(a, b)).toBe(false);
  });

  it('does not merge stories published far apart', () => {
    const a = { ...base, id: 'a', title: 'Nepal parliament passes annual budget bill after debate', canonicalUrl: 'https://a.example/1' };
    const b = { ...base, publishedAt: '2026-11-01T08:00:00.000Z', id: 'b', title: 'Nepal parliament passes annual budget bill after debate', canonicalUrl: 'https://b.example/2' };
    expect(isSameStory(a, b)).toBe(false);
  });

  it('merges only when a distinctive word is shared', () => {
    const a = { ...base, id: 'a', title: 'Team wins big match today evening', canonicalUrl: 'https://a.example/1' };
    const b = { ...base, id: 'b', title: 'Team wins big match tonight evening', canonicalUrl: 'https://b.example/2' };
    // Similar length overlap but no long or numeric shared token.
    expect(isSameStory(a, b)).toBe(false);
  });
});

describe('clusterArticles', () => {
  it('groups a new article with a similar recent one and starts new clusters for the rest', () => {
    let n = 0;
    const makeId = () => `cluster-${(n += 1)}`;
    const recent = [
      { ...base, id: 'old-1', title: 'Nepal parliament passes annual budget bill after debate', canonicalUrl: 'https://old.example/1' },
    ];
    const fresh = [
      { ...base, id: 'new-1', title: 'Nepal parliament passes annual budget bill amid debate', canonicalUrl: 'https://new.example/1' },
      { ...base, id: 'new-2', title: 'Scientists discover a new deep sea species', canonicalUrl: 'https://new.example/2' },
    ];
    const assigned = clusterArticles(fresh, recent, makeId);
    expect(assigned).toHaveLength(2);
    const first = assigned.find((item) => item.id === 'new-1');
    const second = assigned.find((item) => item.id === 'new-2');
    expect(first?.clusterId).toBe('old-1');
    expect(second?.clusterId).not.toBe('old-1');
    expect(second?.clusterTitle).toContain('deep sea');
  });
});
