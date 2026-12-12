import { describe, expect, it } from 'vitest';
import {
  activateVersionState,
  canActivateSyllabusVersion,
  describeSyllabusState,
  isSyllabusVersionEditable,
  nextVersionState,
} from '../../../modules/examination/syllabus-versions';
import { makeSyllabusVersion } from './fixtures';

describe('syllabus versions', () => {
  it('requires approval and a source before a version can be active', () => {
    expect(canActivateSyllabusVersion(makeSyllabusVersion())).toBe(true);
    expect(
      canActivateSyllabusVersion(
        makeSyllabusVersion({ verificationStatus: 'verified', approvalStatus: 'approved' }),
      ),
    ).toBe(false);
    expect(
      canActivateSyllabusVersion(
        makeSyllabusVersion({ verificationStatus: 'approved', approvalStatus: 'pending' }),
      ),
    ).toBe(false);
    expect(canActivateSyllabusVersion(makeSyllabusVersion({ sourceReference: '  ' }))).toBe(false);
  });

  it('does not edit an active version in place', () => {
    expect(isSyllabusVersionEditable(makeSyllabusVersion())).toBe(false);
    expect(
      isSyllabusVersionEditable(
        makeSyllabusVersion({ isActive: false, verificationStatus: 'draft' }),
      ),
    ).toBe(true);
    expect(
      isSyllabusVersionEditable(
        makeSyllabusVersion({ isActive: false, verificationStatus: 'approved' }),
      ),
    ).toBe(false);
  });

  it('retires the old version and keeps it, with a successor link', () => {
    const old = makeSyllabusVersion();
    const retired = nextVersionState(old, 'version-2');
    expect(retired.verificationStatus).toBe('retired');
    expect(retired.isActive).toBe(false);
    expect(retired.supersededByVersionId).toBe('version-2');
    expect(retired.id).toBe(old.id);
    expect(retired.sourceReference).toBe(old.sourceReference);
  });

  it('refuses a version that replaces itself', () => {
    expect(() => nextVersionState(makeSyllabusVersion(), 'version-1')).toThrow();
  });

  it('refuses to retire a version twice', () => {
    expect(() =>
      nextVersionState(
        makeSyllabusVersion({ verificationStatus: 'retired', supersededByVersionId: 'v2' }),
        'version-3',
      ),
    ).toThrow();
  });

  it('refuses a second active version for the same paper', () => {
    expect(() => activateVersionState(makeSyllabusVersion({ isActive: false }), 'other')).toThrow();
  });

  it('describes the state without claiming official content', () => {
    expect(describeSyllabusState(null)).toContain('No syllabus version');
    expect(describeSyllabusState(makeSyllabusVersion())).toContain('active and approved');
    expect(
      describeSyllabusState(makeSyllabusVersion({ verificationStatus: 'draft', isActive: false })),
    ).toContain('not active');
  });
});
