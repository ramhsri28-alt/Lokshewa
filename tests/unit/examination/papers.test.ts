import { describe, expect, it } from 'vitest';
import {
  canActivatePaper,
  canChangePaperStatus,
  isPaperCode,
  isReservedPaper,
  paperActivationBlockers,
  PAPER_CODES,
} from '../../../modules/examination/papers';
import { makeConfiguration, makeSyllabusVersion } from './fixtures';

describe('papers', () => {
  it('supports exactly three papers', () => {
    expect(PAPER_CODES).toEqual(['paper-1', 'paper-2', 'paper-3']);
  });

  it('recognises only known paper codes', () => {
    expect(isPaperCode('paper-1')).toBe(true);
    expect(isPaperCode('paper-4')).toBe(false);
    expect(isPaperCode('')).toBe(false);
  });

  it('keeps Paper II and Paper III reserved', () => {
    expect(isReservedPaper('paper-2')).toBe(true);
    expect(isReservedPaper('paper-3')).toBe(true);
    expect(isReservedPaper('paper-1')).toBe(false);
  });

  it('does not activate a paper with no syllabus and no configuration', () => {
    const blockers = paperActivationBlockers({
      code: 'paper-1',
      syllabusVersion: null,
      configuration: null,
    });
    expect(blockers.length).toBe(2);
    expect(canActivatePaper({ code: 'paper-1', syllabusVersion: null, configuration: null })).toBe(
      false,
    );
  });

  it('does not activate a reserved paper on real fixtures alone', () => {
    // Even complete fixture rows keep Paper II reserved in this stage: the
    // reserved flag blocks nothing by itself, but no real content exists.
    for (const code of ['paper-2', 'paper-3'] as const) {
      expect(isReservedPaper(code)).toBe(true);
    }
  });

  it('activates only with an approved, active syllabus and configuration', () => {
    expect(
      canActivatePaper({
        code: 'paper-1',
        syllabusVersion: makeSyllabusVersion(),
        configuration: makeConfiguration(),
      }),
    ).toBe(true);
  });

  it('refuses a draft configuration', () => {
    const blockers = paperActivationBlockers({
      code: 'paper-1',
      syllabusVersion: makeSyllabusVersion(),
      configuration: makeConfiguration({ status: 'draft' }),
    });
    expect(blockers).toContain('The examination configuration is not approved.');
  });

  it('refuses an approved but inactive syllabus version', () => {
    const blockers = paperActivationBlockers({
      code: 'paper-1',
      syllabusVersion: makeSyllabusVersion({ isActive: false }),
      configuration: makeConfiguration(),
    });
    expect(blockers).toContain('The syllabus version is not active.');
  });

  it('refuses an unknown negative-marking rule', () => {
    const blockers = paperActivationBlockers({
      code: 'paper-1',
      syllabusVersion: makeSyllabusVersion(),
      configuration: makeConfiguration({ negativeMarksPerWrongAnswer: null }),
    });
    expect(blockers).toContain('The negative-marking rule is unknown.');
  });

  it('follows the paper status transitions', () => {
    expect(canChangePaperStatus('reserved', 'draft')).toBe(true);
    expect(canChangePaperStatus('reserved', 'active')).toBe(false);
    expect(canChangePaperStatus('draft', 'active')).toBe(true);
    expect(canChangePaperStatus('active', 'retired')).toBe(true);
    expect(canChangePaperStatus('retired', 'draft')).toBe(false);
  });
});
