import type { SyllabusVersion } from '../../shared/types/examination';

/**
 * Syllabus version rules.
 *
 * A new version never overwrites an old one. The old version is retired, keeps
 * its content, and records which version replaced it. Only one version per
 * paper can be active.
 */

export interface VersionState {
  verificationStatus: SyllabusVersion['verificationStatus'];
  approvalStatus: SyllabusVersion['approvalStatus'];
  isActive: boolean;
  sourceReference: string | null;
}

export function canActivateSyllabusVersion(version: VersionState): boolean {
  return (
    version.verificationStatus === 'approved' &&
    version.approvalStatus === 'approved' &&
    Boolean(version.sourceReference && version.sourceReference.trim().length > 0)
  );
}

/** A version that is active or approved is history: do not edit it in place. */
export function isSyllabusVersionEditable(version: {
  verificationStatus: SyllabusVersion['verificationStatus'];
  isActive: boolean;
}): boolean {
  return !version.isActive && (version.verificationStatus === 'draft' || version.verificationStatus === 'unknown');
}

export function nextVersionState(
  version: SyllabusVersion,
  successorVersionId: string,
): SyllabusVersion {
  if (version.id === successorVersionId) {
    throw new Error('A syllabus version cannot replace itself.');
  }
  if (version.verificationStatus === 'retired') {
    throw new Error('This syllabus version is already retired.');
  }
  return {
    ...version,
    verificationStatus: 'retired',
    isActive: false,
    supersededByVersionId: successorVersionId,
  };
}

export function activateVersionState(
  version: SyllabusVersion,
  activeVersionId: string | null,
): SyllabusVersion {
  if (activeVersionId && activeVersionId !== version.id) {
    throw new Error('Another syllabus version is active. Retire it first.');
  }
  if (!canActivateSyllabusVersion(version)) {
    throw new Error('Only an approved version with a source reference can be active.');
  }
  return { ...version, isActive: true };
}

export function describeSyllabusState(version: SyllabusVersion | null): string {
  if (!version) return 'No syllabus version is recorded.';
  if (version.isActive && version.verificationStatus === 'approved') {
    return `Version ${version.versionLabel} is active and approved.`;
  }
  if (version.verificationStatus === 'retired') {
    return `Version ${version.versionLabel} is retired and kept for history.`;
  }
  return `Version ${version.versionLabel} is ${version.verificationStatus} and not active.`;
}
