import { describe, expect, it } from 'vitest';
import {
  assertSafeFetchTarget,
  canonicalizeUrl,
  hostResolvesPublicly,
  isPublicIpv4,
  isSafeHttpUrl,
  parseSafeUrl,
} from '@modules/current-affairs/url-security';

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const privateLookup = async () => [{ address: '10.0.0.5', family: 4 }];
const mixedLookup = async () => [
  { address: '93.184.216.34', family: 4 },
  { address: '192.168.1.10', family: 4 },
];

describe('isPublicIpv4', () => {
  it('accepts ordinary public addresses', () => {
    expect(isPublicIpv4('93.184.216.34')).toBe(true);
    expect(isPublicIpv4('8.8.8.8')).toBe(true);
    expect(isPublicIpv4('1.1.1.1')).toBe(true);
  });

  it('refuses loopback, private, link-local and documentation ranges', () => {
    for (const ip of [
      '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.20',
      '169.254.169.254', '0.0.0.0', '192.0.2.10', '198.51.100.5', '203.0.113.9',
      '100.64.0.1', '224.0.0.1', '198.18.0.5',
    ]) {
      expect(isPublicIpv4(ip), ip).toBe(false);
    }
  });
});

describe('parseSafeUrl', () => {
  it('accepts normal https feed addresses', () => {
    expect(isSafeHttpUrl('https://feeds.bbci.co.uk/nepali/rss.xml')).toBe(true);
    expect(isSafeHttpUrl('http://example.com/feed')).toBe(true);
    expect(isSafeHttpUrl('https://example.com:443/feed')).toBe(true);
  });

  it('refuses other protocols', () => {
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('ftp://example.com/feed')).toBe(false);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/xml,<rss/>')).toBe(false);
  });

  it('refuses localhost and private literal hosts', () => {
    expect(isSafeHttpUrl('http://localhost/admin')).toBe(false);
    expect(isSafeHttpUrl('http://127.0.0.1/feed')).toBe(false);
    expect(isSafeHttpUrl('http://10.0.0.5/feed')).toBe(false);
    expect(isSafeHttpUrl('http://192.168.1.1/feed')).toBe(false);
    expect(isSafeHttpUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeHttpUrl('http://[::1]/feed')).toBe(false);
    expect(isSafeHttpUrl('http://printer.local/feed')).toBe(false);
  });

  it('refuses credentials and unusual ports', () => {
    expect(isSafeHttpUrl('https://user:pass@example.com/feed')).toBe(false);
    expect(isSafeHttpUrl('http://example.com:8080/feed')).toBe(false);
    expect(isSafeHttpUrl('https://example.com:8443/feed')).toBe(false);
  });

  it('returns null for text that is not a URL', () => {
    expect(parseSafeUrl('not a url')).toBeNull();
    expect(parseSafeUrl('')).toBeNull();
  });
});

describe('hostResolvesPublicly', () => {
  it('accepts a name whose answers are all public', async () => {
    await expect(hostResolvesPublicly('example.com', publicLookup)).resolves.toBe(true);
  });

  it('refuses a name that resolves to a private address', async () => {
    await expect(hostResolvesPublicly('internal.example.com', privateLookup)).resolves.toBe(false);
  });

  it('refuses a name with any private answer', async () => {
    await expect(hostResolvesPublicly('sneaky.example.com', mixedLookup)).resolves.toBe(false);
  });

  it('refuses an empty DNS answer', async () => {
    await expect(hostResolvesPublicly('missing.example.com', async () => [])).resolves.toBe(false);
  });

  it('refuses a DNS failure instead of guessing', async () => {
    await expect(
      hostResolvesPublicly('broken.example.com', async () => {
        throw new Error('ENOTFOUND');
      }),
    ).resolves.toBe(false);
  });
});

describe('assertSafeFetchTarget', () => {
  it('accepts a safe public target', async () => {
    const url = await assertSafeFetchTarget('https://example.com/feed', publicLookup);
    expect(url.hostname).toBe('example.com');
  });

  it('refuses a private target before any fetch', async () => {
    await expect(assertSafeFetchTarget('http://127.0.0.1/feed', publicLookup)).rejects.toThrow('unsafe_url');
    await expect(assertSafeFetchTarget('https://example.com/feed', privateLookup)).rejects.toThrow('unsafe_url');
  });
});

describe('canonicalizeUrl', () => {
  it('removes tracking parameters and fragments', () => {
    expect(canonicalizeUrl('https://Example.com/Story?utm_source=feed&id=1#part')).toBe(
      'https://example.com/Story?id=1',
    );
  });

  it('returns null for unsafe addresses', () => {
    expect(canonicalizeUrl('http://127.0.0.1/admin')).toBeNull();
    expect(canonicalizeUrl('file:///etc/passwd')).toBeNull();
  });
});
