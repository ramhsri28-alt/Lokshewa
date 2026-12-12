import type { MappingStatus } from '../../shared/types/library';
import { MAPPING_STATUS_LABELS } from '../../shared/constants/library';

/**
 * Optional syllabus mapping.
 *
 * A document, chapter or note works without a syllabus topic. Mapping is
 * additive: it never changes the document identifier, the extracted pages or a
 * note body, and it never requires reprocessing the file. An unverified topic is
 * not official, so a mapping stays `suggested` until the user confirms it.
 */

export interface MappingRequest {
  syllabusTopicId: string | null;
  syllabusMappingStatus: MappingStatus;
}

export type MappingValidation = { ok: true } | { ok: false; message: string };

export function validateMapping(request: MappingRequest): MappingValidation {
  if (request.syllabusMappingStatus === 'unmapped' && request.syllabusTopicId !== null) {
    return {
      ok: false,
      message: 'An unmapped item cannot point at a syllabus topic. Choose a mapping status or clear the topic.',
    };
  }
  if (request.syllabusMappingStatus !== 'unmapped' && request.syllabusTopicId === null) {
    return { ok: false, message: 'Choose a syllabus topic to map this item.' };
  }
  return { ok: true };
}

/**
 * The status a mapping request resolves to. Clearing the topic always unmaps,
 * and a new mapping starts as suggested unless the caller confirms it.
 */
export function resolveMappingStatus(
  requested: { syllabusTopicId?: string | null; syllabusMappingStatus?: MappingStatus },
  current: MappingStatus,
): MappingStatus {
  if (requested.syllabusTopicId === null) return 'unmapped';
  if (requested.syllabusMappingStatus) return requested.syllabusMappingStatus;
  if (requested.syllabusTopicId) return current === 'confirmed' ? 'confirmed' : 'suggested';
  return current;
}

export function mappingLabel(status: MappingStatus): string {
  return MAPPING_STATUS_LABELS[status];
}

/**
 * Mapping never needs the original file, so a deleted original does not block
 * it. Kept explicit: some day a caller may be tempted to reprocess.
 */
export function mappingNeedsReprocessing(): false {
  return false;
}
