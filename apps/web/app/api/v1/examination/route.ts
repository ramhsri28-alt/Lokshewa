import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import {
  countSyllabusNodesPerPaper,
  listConfigurations,
  listPapers,
  listSyllabusVersions,
} from '@services/database/examination-repository';
import { composePaperOverviews } from '@modules/examination/overview';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * GET /api/v1/examination — examination overview for the signed-in user.
 * Reference data only: no syllabus content, no configuration values.
 */
export async function GET(): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const [papers, versions, configurations, nodeCounts] = await Promise.all([
      listPapers(supabase),
      listSyllabusVersions(supabase),
      listConfigurations(supabase),
      countSyllabusNodesPerPaper(supabase),
    ]);

    const failure =
      papers.error ?? versions.error ?? configurations.error ?? nodeCounts.error;
    if (failure) return jsonError(failure.code, failure.message, 500);

    const overview = composePaperOverviews({
      papers: papers.data ?? [],
      syllabusVersions: versions.data ?? [],
      configurations: configurations.data ?? [],
      nodeCounts: nodeCounts.data ?? {},
    });

    return noStore(jsonOk({ papers: overview }));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The examination overview failed.', 500);
  }
}
