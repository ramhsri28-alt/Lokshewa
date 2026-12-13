import { describe, expect, it } from 'vitest';
import { parseFeed, FeedParseError } from '@modules/current-affairs/parse-feed';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Example News</title>
    <link>https://example.com/</link>
    <description>Example channel</description>
    <item>
      <title><![CDATA[Nepal parliament passes new budget plan]]></title>
      <description><![CDATA[Lawmakers debated the budget for hours in Kathmandu.]]></description>
      <link>https://example.com/story-1?utm_source=feed</link>
      <guid isPermaLink="false">story-1</guid>
      <pubDate>Sun, 13 Dec 2026 08:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Earthquake felt in eastern Nepal</title>
      <description>People rushed out of buildings after tremors.</description>
      <link>https://example.com/story-2</link>
      <pubDate>not-a-real-date</pubDate>
    </item>
  </channel>
</rss>`;

const ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">
  <title>The Verge</title>
  <entry>
    <author><name>Reporter One</name></author>
    <title type="html"><![CDATA[New phone chip promises longer battery life]]></title>
    <link rel="alternate" type="text/html" href="https://example.com/tech-1" />
    <id>https://example.com/?p=1</id>
    <published>2026-12-13T10:00:00-05:00</published>
    <updated>2026-12-13T11:00:00-05:00</updated>
    <summary type="html"><![CDATA[A new chip could change phones.]]></summary>
  </entry>
  <entry>
    <title>No link entry should be dropped</title>
    <id>tag:example.com,2026:missing</id>
  </entry>
</feed>`;

const RDF = `<?xml version="1.0" encoding="UTF-8"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
  <channel rdf:about="https://example.com/"><title>Nature</title></channel>
  <item rdf:about="https://example.com/nature-1">
    <title>Scientists find new species in the deep sea</title>
    <link>https://example.com/nature-1</link>
    <description>A species never seen before was recorded.</description>
    <dc:date>2026-12-12T00:00:00Z</dc:date>
  </item>
</rdf:RDF>`;

describe('parseFeed', () => {
  it('parses RSS 2.0 with CDATA, guids and dates', () => {
    const entries = parseFeed(RSS);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.title).toBe('Nepal parliament passes new budget plan');
    expect(entries[0]?.guid).toBe('story-1');
    expect(entries[0]?.publishedAt).toBe('2026-12-13T08:00:00.000Z');
    expect(entries[0]?.description).toContain('Kathmandu');
  });

  it('keeps an invalid pubDate as null instead of inventing a date', () => {
    const entries = parseFeed(RSS);
    expect(entries[1]?.publishedAt).toBeNull();
  });

  it('parses Atom alternate links and summaries, and drops entries with no safe link', () => {
    const entries = parseFeed(ATOM);
    // The second Atom entry has only a tag id, which is not a safe http link.
    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toContain('New phone chip');
    expect(entries[0]?.url).toBe('https://example.com/tech-1');
    expect(entries[0]?.description).toContain('new chip');
  });

  it('parses RSS 1.0 RDF items', () => {
    const entries = parseFeed(RDF);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toContain('deep sea');
  });

  it('rejects HTML and other non-feeds', () => {
    expect(() => parseFeed('<html><body>Not a feed</body></html>')).toThrow(FeedParseError);
    try {
      parseFeed('<html><body>Not a feed</body></html>');
    } catch (error) {
      expect(error).toBeInstanceOf(FeedParseError);
      expect((error as FeedParseError).kind).toBe('not_a_feed');
    }
  });

  it('rejects malformed XML with unclosed items', () => {
    const broken = '<rss version="2.0"><channel><item><title>Broken</title></channel></rss>';
    expect(() => parseFeed(broken)).toThrow(FeedParseError);
    try {
      parseFeed(broken);
    } catch (error) {
      expect((error as FeedParseError).kind).toBe('malformed');
    }
  });

  it('reports an empty feed honestly', () => {
    const empty = '<rss version="2.0"><channel><title>Empty</title><link>https://example.com/</link></channel></rss>';
    try {
      parseFeed(empty);
      expect.unreachable();
    } catch (error) {
      expect((error as FeedParseError).kind).toBe('empty');
    }
  });

  it('keeps Nepali headlines as text', () => {
    const nepali = `<?xml version="1.0"?><rss version="2.0"><channel><title>बीबीसी</title>
      <item><title><![CDATA[नेपालमा भूकम्पको धक्का महसुस]]></title>
      <link>https://example.com/ne-1</link>
      <description><![CDATA[पूर्वी नेपालमा भूकम्पको धक्का महसुस गरिएको छ।]]></description>
      <pubDate>Sun, 13 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
    const entries = parseFeed(nepali);
    expect(entries[0]?.title).toContain('भूकम्प');
    expect(entries[0]?.description).toContain('पूर्वी नेपाल');
  });

  it('strips markup from titles and descriptions', () => {
    const dirty = `<rss version="2.0"><channel><item>
      <title>&lt;script&gt;alert(1)&lt;/script&gt; Real headline</title>
      <link>https://example.com/dirty</link>
      <description>&lt;p&gt;Hello &lt;b&gt;world&lt;/b&gt;&lt;/p&gt;</description>
      </item></channel></rss>`;
    const entries = parseFeed(dirty);
    expect(entries[0]?.title).not.toContain('<script>');
    expect(entries[0]?.description).not.toContain('<p>');
  });

  it('drops entries whose link is not a safe http address', () => {
    const unsafe = `<rss version="2.0"><channel>
      <item><title>File link</title><link>file:///etc/passwd</link></item>
      <item><title>Good link</title><link>https://example.com/good</link></item>
      </channel></rss>`;
    const entries = parseFeed(unsafe);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toBe('Good link');
  });
});
