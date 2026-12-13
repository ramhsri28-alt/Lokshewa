import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * URL safety for feed addresses and article links.
 *
 * A feed address comes from the owner, but the server still fetches it, so it
 * is treated as untrusted input. Only http and https are allowed, credentials
 * and non-standard ports are refused, and a host name must resolve only to
 * public addresses. Redirects are checked again at every hop by the fetcher.
 */

export type HostLookup = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

function ipv4ToNumber(address: string): number | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((nums[0] ?? 0) * 2 ** 24 + (nums[1] ?? 0) * 2 ** 16 + (nums[2] ?? 0) * 2 ** 8 + (nums[3] ?? 0)) >>> 0;
}

export function isPublicIpv4(address: string): boolean {
  const value = ipv4ToNumber(address);
  if (value === null) return false;
  const first = Math.floor(value / 2 ** 24);
  const second = Math.floor((value % 2 ** 24) / 2 ** 16);
  if (first === 0 || first === 127 || first >= 224) return false; // this host, loopback, multicast/reserved
  if (first === 10) return false; // private
  if (first === 172 && second >= 16 && second <= 31) return false; // private
  if (first === 192 && second === 168) return false; // private
  if (first === 192 && second === 0) return false; // 192.0.0.0/24 and 192.0.2.0/24 documentation
  if (first === 198 && (second === 18 || second === 19)) return false; // benchmark testing
  if (first === 198 && second === 51) return false; // documentation TEST-NET-2
  if (first === 203 && second === 0) return false; // documentation TEST-NET-3
  if (first === 100 && second >= 64 && second <= 127) return false; // shared address space
  if (first === 169 && second === 254) return false; // link local, cloud metadata
  return true;
}

export function isPublicIpv6(address: string): boolean {
  const lower = address.toLowerCase().split('%')[0] ?? '';
  if (lower === '::1' || lower === '::') return false;
  if (lower.startsWith('fe80:')) return false; // link local
  if (lower.startsWith('fc') || lower.startsWith('fd')) return false; // unique local
  if (lower.startsWith('ff')) return false; // multicast
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) return isPublicIpv4(mapped);
    return false;
  }
  if (/^2001:db8:/.test(lower)) return false; // documentation
  return net.isIPv6(lower);
}

export function isPublicAddress(address: string): boolean {
  if (net.isIPv4(address)) return isPublicIpv4(address);
  if (net.isIPv6(address)) return isPublicIpv6(address);
  return false;
}

/**
 * Parse and structurally validate a URL. Returns null for anything unsafe:
 * a bad protocol, embedded credentials, a blocked host name, a literal
 * private address, or a port other than the protocol default.
 */
export function parseSafeUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOSTNAMES.has(host)) return null;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) return null;
  if (net.isIP(host) && !isPublicAddress(host)) return null;
  if (url.port) {
    const expected = url.protocol === 'https:' ? '443' : '80';
    if (url.port !== expected) return null;
  }
  return url;
}

/** True when the value is a structurally safe http(s) URL. */
export function isSafeHttpUrl(raw: string): boolean {
  return parseSafeUrl(raw) !== null;
}

/** Resolve a host name and check every answer is a public address. */
export async function hostResolvesPublicly(
  hostname: string,
  lookup: HostLookup = (name) => dns.lookup(name, { all: true, verbatim: true }),
): Promise<boolean> {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(host)) return isPublicAddress(host);
  try {
    const answers = await lookup(host);
    if (answers.length === 0) return false;
    return answers.every((answer) => isPublicAddress(answer.address));
  } catch {
    return false;
  }
}

/**
 * Full check used before any fetch: structure plus DNS. A literal public IP
 * needs no lookup. A name that resolves to any private address is refused,
 * which also stops a name that mixes public and private answers.
 */
export async function assertSafeFetchTarget(
  raw: string,
  lookup?: HostLookup,
): Promise<URL> {
  const url = parseSafeUrl(raw);
  if (!url) throw new Error('unsafe_url');
  const ok = lookup ? await hostResolvesPublicly(url.hostname, lookup) : await hostResolvesPublicly(url.hostname);
  if (!ok) throw new Error('unsafe_url');
  return url;
}

/**
 * Remove tracking parameters and fragments, lower-case the host, and drop a
 * default port, so the same article from two feeds shares one key.
 */
export function canonicalizeUrl(raw: string): string | null {
  const url = parseSafeUrl(raw);
  if (!url) return null;
  url.hash = '';
  url.hostname = url.hostname.toLowerCase();
  if (
    (url.protocol === 'https:' && url.port === '443') ||
    (url.protocol === 'http:' && url.port === '80')
  ) {
    url.port = '';
  }
  const tracking = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'utm_id', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'at_medium', 'at_campaign',
  ];
  for (const key of tracking) url.searchParams.delete(key);
  let text = url.toString();
  if (text.endsWith('/') && url.pathname.length > 1) text = text.slice(0, -1);
  return text;
}

/** Strip tags and decode the common entities. Feed text is rendered as text. */
export function stripToText(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => {
      const n = Number(code);
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, code: string) => {
      const n = Number.parseInt(code, 16);
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}
