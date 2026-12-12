import { describe, expect, it } from 'vitest';
import {
  activeVersionFor,
  composePaperOverviews,
  latestConfigurationFor,
} from '../../../modules/examination/overview';
import { paperReadiness, readinessLabel } from '../../../modules/examination/readiness';
import type { Paper } from '../../../shared/types/examination';
import { makeConfiguration, makePaper, makeSyllabusVersion } from './fixtures';

function threePapers(): Paper[] {
  return [
    makePaper(),
    makePaper({ id: 'paper-2-id', code: 'paper-2', name: 'Paper II', position: 2, status: 'reserved' }),
    makePaper({ id: 'paper-3-id', code: 'paper-3', name: 'Paper III', position: 3, status: 'reserved' }),
  ];
}

describe('paper overview', () => {
  it('shows all three papers even when nothing is recorded', () => {
    const overviews = composePaperOverviews({
      papers: threePapers(),
      syllabusVersions: [],
      configurations: [],
      nodeCounts: {},
    });
    expect(overviews.map((paper) => paper.code)).toEqual(['paper-1', 'paper-2', 'paper-3']);
    expect(overviews.every((paper) => paper.syllabus.versionCount === 0)).toBe(true);
    expect(overviews.every((paper) => paper.syllabus.contentNodeCount === 0)).toBe(true);
    expect(overviews.every((paper) => paper.configuration.status === null)).toBe(true);
  });

  it('reports Paper II and Paper III as reserved with no content', () => {
    const overviews = composePaperOverviews({
      papers: threePapers(),
      syllabusVersions: [],
      configurations: [],
      nodeCounts: {},
    });
    const reserved = overviews.filter((paper) => paper.readiness === 'reserved');
    expect(reserved.map((paper) => paper.code)).toEqual(['paper-2', 'paper-3']);
    expect(readinessLabel('reserved')).toContain('No syllabus');
  });

  it('does not mark an unknown configuration as official', () => {
    const overviews = composePaperOverviews({
      papers: threePapers(),
      syllabusVersions: [],
      configurations: [makeConfiguration({ status: 'unknown', isActive: false })],
      nodeCounts: {},
    });
    expect(overviews[0]!.readiness).toBe('unknown_configuration');
    expect(overviews[0]!.configuration.hasVerifiedConfiguration).toBe(false);
  });

  it('does not mark a paper official when only the configuration is approved', () => {
    const overviews = composePaperOverviews({
      papers: threePapers(),
      syllabusVersions: [],
      configurations: [makeConfiguration()],
      nodeCounts: {},
    });
    expect(overviews[0]!.readiness).not.toBe('official_active');
  });

  it('marks a paper official only with an approved active syllabus too', () => {
    const overviews = composePaperOverviews({
      papers: threePapers(),
      syllabusVersions: [makeSyllabusVersion()],
      configurations: [makeConfiguration({ syllabusVersionId: 'version-1' })],
      nodeCounts: { 'paper-1-id': { subjects: 1, chapters: 2, topics: 3 } },
    });
    expect(overviews[0]!.readiness).toBe('official_active');
    expect(overviews[0]!.syllabus.activeVersionVerified).toBe(true);
    expect(overviews[0]!.syllabus.contentNodeCount).toBe(6);
    expect(overviews[0]!.configuration.hasVerifiedConfiguration).toBe(true);
  });

  it('prefers the active configuration and the active version', () => {
    const active = makeConfiguration({ id: 'active', versionLabel: 'v2' });
    const inactive = makeConfiguration({ id: 'inactive', versionLabel: 'v1', isActive: false });
    expect(latestConfigurationFor([inactive, active], 'paper-1-id')?.id).toBe('active');

    const oldVersion = makeSyllabusVersion({ id: 'v1', isActive: false, verificationStatus: 'retired' });
    expect(activeVersionFor([oldVersion, makeSyllabusVersion({ id: 'v2' })], 'paper-1-id')?.id).toBe(
      'v2',
    );
  });

  it('reports an incomplete configuration before an official state', () => {
    const readiness = paperReadiness({
      code: 'paper-1',
      syllabusVersion: makeSyllabusVersion(),
      configuration: makeConfiguration({ durationMinutes: null }),
    });
    expect(readiness).toBe('incomplete_configuration');
    expect(readinessLabel(readiness)).toContain('incomplete');
  });
});
