import type {
  ExaminationConfiguration,
  Paper,
  PaperOverview,
  SyllabusVersion,
} from '../../shared/types/examination';
import type { SyllabusNodeCounts } from '../../services/database/examination-repository';
import { paperReadiness } from './readiness';

/**
 * Build the paper overview from rows. Pure: no query, no React.
 * A paper with no rows still appears, because all three papers must exist.
 */

export interface OverviewInput {
  papers: readonly Paper[];
  syllabusVersions: readonly SyllabusVersion[];
  configurations: readonly ExaminationConfiguration[];
  nodeCounts: Readonly<Record<string, SyllabusNodeCounts>>;
}

export function activeVersionFor(
  versions: readonly SyllabusVersion[],
  paperId: string,
): SyllabusVersion | null {
  return (
    versions.find((version) => version.paperId === paperId && version.isActive) ??
    versions.find((version) => version.paperId === paperId) ??
    null
  );
}

export function latestConfigurationFor(
  configurations: readonly ExaminationConfiguration[],
  paperId: string,
): ExaminationConfiguration | null {
  const forPaper = configurations.filter((configuration) => configuration.paperId === paperId);
  return forPaper.find((configuration) => configuration.isActive) ?? forPaper[0] ?? null;
}

export function composePaperOverviews(input: OverviewInput): PaperOverview[] {
  const emptyCounts: SyllabusNodeCounts = { subjects: 0, chapters: 0, topics: 0 };

  return input.papers.map((paper) => {
    const allVersions = input.syllabusVersions.filter(
      (version) => version.paperId === paper.id,
    );
    const version = activeVersionFor(input.syllabusVersions, paper.id);
    const configuration = latestConfigurationFor(input.configurations, paper.id);
    const counts = input.nodeCounts[paper.id] ?? emptyCounts;

    return {
      id: paper.id,
      code: paper.code,
      name: paper.name,
      position: paper.position,
      status: paper.status,
      readiness: paperReadiness({
        code: paper.code,
        syllabusVersion: version,
        configuration,
      }),
      syllabus: {
        versionCount: allVersions.length,
        activeVersionLabel: version?.isActive ? version.versionLabel : null,
        activeVersionVerified:
          Boolean(version?.isActive) &&
          version?.verificationStatus === 'approved' &&
          version?.approvalStatus === 'approved',
        contentNodeCount: counts.subjects + counts.chapters + counts.topics,
      },
      configuration: {
        versionLabel: configuration?.versionLabel ?? null,
        status: configuration?.status ?? null,
        isActive: configuration?.isActive ?? false,
        hasVerifiedConfiguration: configuration?.status === 'approved' && configuration.isActive,
        availability: configuration?.availability ?? null,
      },
    };
  });
}
