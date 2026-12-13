import { validateFeedSchema } from '@shared/schemas/current-affairs';
import { fetchFeedXml, FeedFetchError } from '@modules/current-affairs/fetch-feed';
import { parseFeed, FeedParseError } from '@modules/current-affairs/parse-feed';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/current-affairs/sources/validate — owner only.
 * Fetches and parses one feed without saving anything, so a source can be
 * tested before it is enabled.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = validateFeedSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the feed address.', 400, zodErrorDetails(parsed.error));
  }

  try {
    const fetched = await fetchFeedXml(parsed.data.feedUrl);
    if (fetched.status === 'not_modified' || !fetched.xml) {
      return noStore(jsonOk({
        valid: false,
        message: 'The feed returned no new content to check.',
        sampleTitle: null,
        entriesSeen: 0,
      }));
    }
    const entries = parseFeed(fetched.xml);
    return noStore(jsonOk({
      valid: true,
      message: `This feed works. It has ${entries.length} usable ${entries.length === 1 ? 'entry' : 'entries'}.`,
      sampleTitle: entries[0]?.title ?? null,
      entriesSeen: entries.length,
    }));
  } catch (error) {
    if (error instanceof FeedFetchError) {
      return noStore(jsonOk({
        valid: false,
        message: error.message,
        sampleTitle: null,
        entriesSeen: 0,
      }));
    }
    if (error instanceof FeedParseError) {
      return noStore(jsonOk({
        valid: false,
        message: error.message,
        sampleTitle: null,
        entriesSeen: 0,
      }));
    }
    return jsonError('server_error', 'The feed could not be tested.', 500);
  }
}
