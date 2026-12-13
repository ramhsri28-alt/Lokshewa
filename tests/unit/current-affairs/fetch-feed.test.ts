import { describe, expect, it, vi } from 'vitest';
import { fetchFeedXml, FeedFetchError } from '@modules/current-affairs/fetch-feed';

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const privateLookup = async () => [{ address: '10.0.0.5', family: 4 }];

function xmlResponse(body: string, headers: Record<string, string> = {}, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/rss+xml; charset=utf-8', ...headers },
  });
}

describe('fetchFeedXml', () => {
  it('fetches and returns a feed with its validators', async () => {
    const fetchImpl = vi.fn(async () => xmlResponse('<rss version="2.0"><channel/></rss>', { etag: '"v1"' }));
    const result = await fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup });
    expect(result.status).toBe('ok');
    expect(result.etag).toBe('"v1"');
    expect(result.xml).toContain('<rss');
  });

  it('sends conditional headers and honours 304', async () => {
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers['If-None-Match']).toBe('"v1"');
      return new Response(null, { status: 304 });
    });
    const result = await fetchFeedXml('https://example.com/feed', {
      fetchImpl,
      dnsLookup: publicLookup,
      etag: '"v1"',
    });
    expect(result.status).toBe('not_modified');
    expect(result.httpStatus).toBe(304);
  });

  it('refuses a private target without calling fetch', async () => {
    const fetchImpl = vi.fn(async () => xmlResponse('<rss/>'));
    await expect(
      fetchFeedXml('http://127.0.0.1/feed', { fetchImpl, dnsLookup: publicLookup }),
    ).rejects.toMatchObject({ kind: 'unsafe_url' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a public name that resolves privately', async () => {
    const fetchImpl = vi.fn(async () => xmlResponse('<rss/>'));
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: privateLookup }),
    ).rejects.toMatchObject({ kind: 'unsafe_url' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('follows a safe redirect once', async () => {
    const fetchImpl = vi.fn(async (urlInput: unknown) => {
      const url = String(urlInput);
      if (url.includes('old.example.com')) {
        return new Response(null, { status: 301, headers: { location: 'https://example.com/feed' } });
      }
      return xmlResponse('<rss version="2.0"><channel/></rss>');
    });
    const result = await fetchFeedXml('https://old.example.com/feed', { fetchImpl, dnsLookup: publicLookup });
    expect(result.status).toBe('ok');
    expect(result.finalUrl).toBe('https://example.com/feed');
  });

  it('refuses a redirect to a private address', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } }),
    );
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup }),
    ).rejects.toMatchObject({ kind: 'unsafe_url' });
  });

  it('stops after too many redirects', async () => {
    let count = 0;
    const fetchImpl = vi.fn(async () => {
      count += 1;
      return new Response(null, {
        status: 302,
        headers: { location: `https://example.com/hop-${count}` },
      });
    });
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup }),
    ).rejects.toMatchObject({ kind: 'too_many_redirects' });
  });

  it('reports an HTTP error status with the code', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 404 }));
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup }),
    ).rejects.toMatchObject({ kind: 'bad_status', httpStatus: 404 });
  });

  it('refuses a non-XML content type', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response('<html>hello</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    // text/html is a text type, but the parser will reject it later; the
    // fetcher only hard-refuses binary types.
    const result = await fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup });
    expect(result.xml).toContain('<html>');

    const binaryFetch = vi.fn(async () =>
      new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } }),
    );
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl: binaryFetch, dnsLookup: publicLookup }),
    ).rejects.toMatchObject({ kind: 'bad_content_type' });
  });

  it('enforces the response size limit by declared length', async () => {
    const fetchImpl = vi.fn(async () =>
      xmlResponse('<rss/>', { 'content-length': '999999999' }),
    );
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup, maxBytes: 1024 }),
    ).rejects.toMatchObject({ kind: 'too_large' });
  });

  it('enforces the response size limit while streaming', async () => {
    const big = `<rss>${'x'.repeat(5000)}</rss>`;
    const fetchImpl = vi.fn(async () => xmlResponse(big));
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup, maxBytes: 1024 }),
    ).rejects.toMatchObject({ kind: 'too_large' });
  });

  it('times out a slow feed', async () => {
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      await new Promise((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        setTimeout(resolve, 5000);
      });
      return xmlResponse('<rss/>');
    }) as unknown as typeof fetch;
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup, timeoutMs: 20 }),
    ).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('reports a network failure', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('socket hang up');
    });
    await expect(
      fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup }),
    ).rejects.toMatchObject({ kind: 'network' });
  });

  it('uses only manual redirects, never automatic ones', async () => {
    let seenRedirect: string | undefined;
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      seenRedirect = init?.redirect;
      return xmlResponse('<rss version="2.0"><channel/></rss>');
    });
    await fetchFeedXml('https://example.com/feed', { fetchImpl, dnsLookup: publicLookup });
    expect(seenRedirect).toBe('manual');
  });

  it('never leaves a dangling FeedFetchError type', async () => {
    const err = new FeedFetchError('network', 'x');
    expect(err.name).toBe('FeedFetchError');
  });
});
