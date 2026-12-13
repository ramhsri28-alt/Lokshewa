import { NEWS_LIMITS } from '../../shared/constants/current-affairs';
import { assertSafeFetchTarget, parseSafeUrl } from './url-security';

/**
 * Safe feed fetching.
 *
 * - The address is checked before the request (protocol, credentials, port,
 *   host name) and again after DNS resolution (every answer must be public).
 * - Redirects are followed by hand, at most three, and every hop is checked
 *   the same way, so a public feed cannot bounce the server to a private
 *   address.
 * - The response body is read with a hard size cap, the request has a
 *   timeout, and only XML/text content types are accepted.
 * - ETag and Last-Modified are stored and sent back on the next request.
 */

export interface FetchFeedOptions {
  etag?: string | null;
  lastModified?: string | null;
  timeoutMs?: number;
  maxBytes?: number;
  fetchImpl?: typeof fetch;
  dnsLookup?: Parameters<typeof assertSafeFetchTarget>[1];
  userAgent?: string;
}

export interface FetchFeedResult {
  status: 'ok' | 'not_modified';
  xml: string | null;
  httpStatus: number;
  etag: string | null;
  lastModified: string | null;
  finalUrl: string;
  bytes: number;
}

export class FeedFetchError extends Error {
  readonly kind:
    | 'unsafe_url'
    | 'timeout'
    | 'too_large'
    | 'bad_status'
    | 'bad_content_type'
    | 'too_many_redirects'
    | 'network';
  readonly httpStatus: number | null;
  constructor(
    kind: FeedFetchError['kind'],
    message: string,
    httpStatus: number | null = null,
  ) {
    super(message);
    this.name = 'FeedFetchError';
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}

const TEXT_CONTENT = /^(application\/(rss\+xml|atom\+xml|xml|xhtml\+xml)|text\/(xml|plain|xhtml)|application\/json)/i;

/**
 * Only feed-shaped types pass. HTML passes the structural test too, so the
 * parser can reject it with a clear not-a-feed error; images and binary
 * payloads are refused here.
 */
export function isAcceptableFeedContentType(contentType: string): boolean {
  if (!contentType) return true;
  return TEXT_CONTENT.test(contentType) || /text\/html/i.test(contentType);
}

export async function fetchFeedXml(
  rawUrl: string,
  options: FetchFeedOptions = {},
): Promise<FetchFeedResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? NEWS_LIMITS.fetchTimeoutMs;
  const maxBytes = options.maxBytes ?? NEWS_LIMITS.maxResponseBytes;
  const userAgent = options.userAgent ?? 'LoksewaDesk/0.1 (+current-affairs; personal study tool)';

  let current: URL;
  try {
    current = await assertSafeFetchTarget(rawUrl, options.dnsLookup);
  } catch {
    throw new FeedFetchError('unsafe_url', 'The feed address is not safe to fetch.');
  }

  for (let hop = 0; hop <= NEWS_LIMITS.maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      const headers: Record<string, string> = {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'User-Agent': userAgent,
      };
      if (hop === 0) {
        if (options.etag) headers['If-None-Match'] = options.etag;
        if (options.lastModified) headers['If-Modified-Since'] = options.lastModified;
      }
      response = await fetchImpl(current.toString(), {
        redirect: 'manual',
        signal: controller.signal,
        headers,
      });
    } catch (error) {
      clearTimeout(timer);
      const aborted = error instanceof Error && error.name === 'AbortError';
      throw new FeedFetchError(
        aborted ? 'timeout' : 'network',
        aborted ? 'The feed request timed out.' : 'The feed could not be reached.',
      );
    }
    clearTimeout(timer);

    if (response.status === 304) {
      return {
        status: 'not_modified',
        xml: null,
        httpStatus: 304,
        etag: response.headers.get('etag') ?? options.etag ?? null,
        lastModified: response.headers.get('last-modified') ?? options.lastModified ?? null,
        finalUrl: current.toString(),
        bytes: 0,
      };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new FeedFetchError('bad_status', `The feed returned HTTP ${response.status}.`, response.status);
      }
      if (hop >= NEWS_LIMITS.maxRedirects) {
        throw new FeedFetchError('too_many_redirects', 'The feed redirects too many times.');
      }
      let next: URL;
      try {
        next = await assertSafeFetchTarget(new URL(location, current).toString(), options.dnsLookup);
      } catch {
        throw new FeedFetchError('unsafe_url', 'The feed redirects to an address that is not safe to fetch.');
      }
      // A redirect to the same feed is a loop, not progress.
      if (next.toString() === current.toString()) {
        throw new FeedFetchError('too_many_redirects', 'The feed redirects to itself.');
      }
      current = next;
      continue;
    }

    if (response.status !== 200) {
      throw new FeedFetchError('bad_status', `The feed returned HTTP ${response.status}.`, response.status);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType && !isAcceptableFeedContentType(contentType)) {
      throw new FeedFetchError('bad_content_type', 'The feed response is not XML text.', response.status);
    }

    const declared = Number(response.headers.get('content-length') ?? '');
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new FeedFetchError('too_large', 'The feed response is too large.', response.status);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new FeedFetchError('network', 'The feed returned no readable body.', response.status);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new FeedFetchError('too_large', 'The feed response is too large.', response.status);
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof FeedFetchError) throw error;
      throw new FeedFetchError('network', 'The feed response could not be read fully.', response.status);
    }

    const bytes = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    const xml = new TextDecoder('utf-8').decode(concatBytes(chunks, bytes));
    return {
      status: 'ok',
      xml,
      httpStatus: 200,
      etag: response.headers.get('etag'),
      lastModified: response.headers.get('last-modified'),
      finalUrl: current.toString(),
      bytes,
    };
  }

  throw new FeedFetchError('too_many_redirects', 'The feed redirects too many times.');
}

function concatBytes(chunks: Uint8Array[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Structural check only, for validating a submitted address before a fetch. */
export function feedUrlIsStructurallySafe(raw: string): boolean {
  return parseSafeUrl(raw) !== null;
}
