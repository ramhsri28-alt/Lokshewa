import { NEWS_LIMITS } from '../../shared/constants/current-affairs';
import type { FeedEntry } from '../../shared/types/current-affairs';
import { canonicalizeUrl, parseSafeUrl, stripToText } from './url-security';

/**
 * RSS 2.0, RSS 1.0 (RDF) and Atom parsing with a small, strict reader.
 *
 * The reader never runs scripts and never keeps markup: titles and
 * descriptions are reduced to plain text. An entry without a safe http(s)
 * link or a usable headline is dropped, not repaired. A document that is
 * not a feed, or that is broken XML, raises a clear error so the caller can
 * record the source as failed and move on.
 */

export class FeedParseError extends Error {
  readonly kind: 'malformed' | 'not_a_feed' | 'empty';
  constructor(kind: 'malformed' | 'not_a_feed' | 'empty', message: string) {
    super(message);
    this.name = 'FeedParseError';
    this.kind = kind;
  }
}

function decodeXmlText(value: string): string {
  let text = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  text = text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
  return text;
}

function innerText(block: string, tag: string): string | null {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
  const match = block.match(pattern);
  if (!match?.[1]) return null;
  const text = stripToText(decodeXmlText(match[1]));
  return text.length > 0 ? text : null;
}

function innerTextAny(block: string, tags: readonly string[]): string | null {
  for (const tag of tags) {
    const value = innerText(block, tag);
    if (value) return value;
  }
  return null;
}

function attribute(block: string, tag: string, attr: string, extra?: string): string | null {
  const pattern = new RegExp(
    `<${tag}\\b([^>]*)>`,
    'i',
  );
  let match: RegExpExecArray | null;
  const wanted = new RegExp(`${attr}\\s*=\\s*"([^"]*)"|${attr}\\s*=\\s*'([^']*)'`, 'i');
  while ((match = pattern.exec(block)) !== null) {
    const attrs = match[1] ?? '';
    const value = attrs.match(wanted);
    const found = value?.[1] ?? value?.[2] ?? null;
    if (!found) continue;
    if (extra && !attrs.toLowerCase().includes(extra.toLowerCase())) continue;
    return decodeXmlText(found).trim();
  }
  return null;
}

function parseDate(raw: string | null): string | null {
  if (!raw) return null;
  const time = new Date(raw).getTime();
  if (!Number.isFinite(time)) return null;
  // Reject dates far in the future or before 2000; they are feed errors.
  const now = Date.now();
  const year = new Date(time).getUTCFullYear();
  if (year < 2000 || time > now + 2 * 24 * 60 * 60 * 1000) return null;
  return new Date(time).toISOString();
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function normaliseEntry(entry: FeedEntry): FeedEntry | null {
  const title = truncate(entry.title.trim().replace(/\s+/g, ' '), NEWS_LIMITS.titleMax);
  if (title.length === 0) return null;
  const safe = parseSafeUrl(entry.url);
  if (!safe) return null;
  const canonical = canonicalizeUrl(entry.url);
  if (!canonical) return null;
  return {
    title,
    url: safe.toString(),
    guid: entry.guid ? entry.guid.slice(0, 2048) : null,
    description: entry.description
      ? truncate(stripToText(entry.description), NEWS_LIMITS.descriptionMax)
      : null,
    publishedAt: parseDate(entry.publishedAt),
    language: entry.language,
  };
}

function parseRssItems(xml: string): FeedEntry[] {
  const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];
  const out: FeedEntry[] = [];
  for (const match of items) {
    const block = match[1] ?? '';
    const title = innerTextAny(block, ['title']);
    const link = innerTextAny(block, ['link', 'guid']);
    if (!title || !link) continue;
    const guid = innerTextAny(block, ['guid']);
    // A guid that is also the link is not a separate identifier.
    const entry: FeedEntry = {
      title,
      url: link,
      guid: guid && guid !== link ? guid : null,
      description: innerTextAny(block, ['description', 'content:encoded', 'summary']),
      publishedAt: innerTextAny(block, ['pubDate', 'dc:date', 'date', 'published', 'updated']),
      language: innerTextAny(block, ['language', 'dc:language']),
    };
    const normalised = normaliseEntry(entry);
    if (normalised) out.push(normalised);
    if (out.length >= NEWS_LIMITS.maxEntriesPerFeed) break;
  }
  return out;
}

function parseAtomEntries(xml: string): FeedEntry[] {
  const entries = [...xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)];
  const out: FeedEntry[] = [];
  for (const match of entries) {
    const block = match[1] ?? '';
    const title = innerTextAny(block, ['title']);
    const link = attribute(block, 'link', 'href', 'alternate') ?? attribute(block, 'link', 'href');
    const id = innerTextAny(block, ['id']);
    if (!title || (!link && !id)) continue;
    const entry: FeedEntry = {
      title,
      url: link ?? id ?? '',
      guid: id && id !== link ? id : null,
      description: innerTextAny(block, ['summary', 'content', 'description']),
      publishedAt: innerTextAny(block, ['published', 'updated', 'pubDate']),
      language: null,
    };
    const normalised = normaliseEntry(entry);
    if (normalised) out.push(normalised);
    if (out.length >= NEWS_LIMITS.maxEntriesPerFeed) break;
  }
  return out;
}

/**
 * Parse one feed document. Throws FeedParseError with a safe message when the
 * document is not a usable feed, so the source can be marked failed without
 * losing articles collected earlier.
 */
export function parseFeed(xml: string): FeedEntry[] {
  const text = xml.replace(/^\uFEFF/, '');
  const lower = text.slice(0, 4096).toLowerCase();
  const looksLikeXml = lower.includes('<rss') || lower.includes('<feed') || lower.includes('<rdf');
  if (!looksLikeXml) {
    throw new FeedParseError('not_a_feed', 'The response is not an RSS or Atom feed.');
  }
  if (!/<(rss|feed|rdf)\b/i.test(text)) {
    throw new FeedParseError('not_a_feed', 'The response is not an RSS or Atom feed.');
  }
  // A feed with unclosed item/entry tags is malformed, not empty.
  const openItems = (text.match(/<item(?:\s[^>]*)?>/gi) ?? []).length;
  const closeItems = (text.match(/<\/item>/gi) ?? []).length;
  const openEntries = (text.match(/<entry(?:\s[^>]*)?>/gi) ?? []).length;
  const closeEntries = (text.match(/<\/entry>/gi) ?? []).length;
  if (openItems !== closeItems || openEntries !== closeEntries) {
    throw new FeedParseError('malformed', 'The feed XML is not complete.');
  }

  const entries = parseRssItems(text);
  const combined = entries.length > 0 ? entries : parseAtomEntries(text);
  if (combined.length === 0) {
    // A well-formed feed with no usable entries is an honest empty result.
    if (openItems + openEntries === 0) {
      throw new FeedParseError('empty', 'The feed has no entries.');
    }
  }
  return combined;
}
