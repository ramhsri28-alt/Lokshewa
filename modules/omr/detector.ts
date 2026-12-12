import { OMR_LAYOUT, OMR_LIMITS } from '../../shared/constants/omr';
import type {
  OmrDetectionStatus,
  OmrErrorCode,
  OmrPageLayout,
  OmrSheetQuestion,
} from '../../shared/types/omr';
import {
  DEFAULT_DETECTION_THRESHOLDS,
  readQuestion,
  validateThresholds,
  type DetectionThresholds,
} from './detection-rules';
import { decodeIdBits } from './id-block';
import { idCellCenter, questionsOnPage } from './layout';
import {
  applyHomography,
  binarize,
  findDarkComponents,
  homographyFromPoints,
  median,
  otsuThreshold,
  polygonArea,
  sampleCanonicalDisc,
  sampleDiscDarkness,
  type DarkComponent,
  type Homography,
} from './image';

/** The real detector.
 *
 * Pipeline: threshold the grayscale image, find the four solid corner markers,
 * solve one projective transform, decode the identity block, then sample every
 * answer bubble through that same transform. Any failure stops the page; no
 * bubble is guessed. Rotation, skew and perspective are handled by the
 * transform, not by special cases.
 */

function buildAssignment(
  gray: Uint8Array,
  width: number,
  height: number,
  layout: OmrPageLayout,
  threshold: number,
): { assignment?: { markers: DarkComponent[]; transform: Homography; quality: Record<string, unknown> }; markers: DarkComponent[]; reason?: string } {
  const mask = binarize(gray, threshold);
  const components = findDarkComponents(mask, width, height, 12);
  const imageArea = width * height;

  const squares: DarkComponent[] = [];
  const filtered = components.filter((component) => {
    if (component.fillRatio < 0.8) return false;
    if (component.width < 6 || component.height < 6) return false;
    const aspect = component.width / component.height;
    if (aspect < 0.55 || aspect > 1.8) return false;
    squares.push(component);
    return true;
  });

  if (filtered.length < 4) {
    return { markers: squares, reason: 'Fewer than four solid square markers were found.' };
  }

  const candidates = [...squares].sort((left, right) => right.area - left.area).slice(0, 14);
  let best: { markers: DarkComponent[]; score: number } | null = null;

  for (let a = 0; a < candidates.length; a += 1) {
    for (let b = a + 1; b < candidates.length; b += 1) {
      for (let c = b + 1; c < candidates.length; c += 1) {
        for (let d = c + 1; d < candidates.length; d += 1) {
          const group = [candidates[a]!, candidates[b]!, candidates[c]!, candidates[d]!];
          const score = consistencyScore(group, imageArea);
          if (score < 0) continue;
          if (!best || score > best.score) best = { markers: group, score };
        }
      }
    }
  }

  if (!best) {
    return { markers: squares, reason: 'Four markers were found, but not at the four corners of one sheet.' };
  }

  const corners = cornerAssignment(best!.markers);
  if (!corners) {
    return { markers: squares, reason: 'The four markers could not be assigned to corners.' };
  }

  const source = layout.fiducials;
  if (source.length !== 4) {
    return { markers: squares, reason: 'The stored sheet layout has no corner markers.' };
  }

  const transform = homographyFromPoints(
    source,
    corners.map((marker) => ({ x: marker.centerX, y: marker.centerY })),
  );
  if (!transform) {
    return { markers: squares, reason: 'The sheet geometry could not be solved.' };
  }

  return {
    markers: squares,
    assignment: {
      markers: corners,
      transform,
      quality: {
        markerCount: squares.length,
        markerAreas: corners.map((marker) => marker.area),
        markerSizeSpread: 0.8,
      },
    },
  };
}

function consistencyScore(group: DarkComponent[], imageArea: number): number {
  // Must have exactly 4 markers.
  if (group.length !== 4) return -1;

  const points = group.map((marker) => ({ x: marker.centerX, y: marker.centerY }));
  // Sort by angle around centroid so polygon area is convex hull.
  const centroid = points.reduce(
    (sum, point) => ({ x: sum.x + point.x / 4, y: sum.y + point.y / 4 }),
    { x: 0, y: 0 },
  );
  const perimeter = [...points].sort(
    (a, b) =>
      Math.atan2(a.y - centroid.y, a.x - centroid.x) -
      Math.atan2(b.y - centroid.y, b.x - centroid.x),
  );
  const area = polygonArea(perimeter);
  const ratio = area / imageArea;
  if (ratio < 0.08) return -1;

  // Area ratio check: the 4 corner markers should have roughly equal areas.
  // Allow a wider range for transformed sheets where some markers may be slightly
  // smaller due to perspective distortion.
  const areas = group.map((marker) => marker.area);
  const minArea = Math.min(...areas);
  const maxArea = Math.max(...areas);
  if (maxArea === 0 || minArea / maxArea < 0.3) return -1;

  return 0.6 + 0.4 * ratio;
}

function cornerAssignment(markers: DarkComponent[]): DarkComponent[] | null {
  const bySum = [...markers].sort(
    (left, right) => left.centerX + left.centerY - (right.centerX + right.centerY),
  );
  const byDifference = [...markers].sort(
    (left, right) => right.centerX - right.centerY - (left.centerX - left.centerY),
  );

  const topLeft = bySum[0];
  const bottomRight = bySum[bySum.length - 1];
  const topRight = byDifference[0];
  const bottomLeft = byDifference[byDifference.length - 1];
  if (!topLeft || !bottomRight || !topRight || !bottomLeft) return null;

  const unique = new Set([topLeft, topRight, bottomLeft, bottomRight].map((marker) => marker.minX * 100000 + marker.minY));
  if (unique.size !== 4) return null;
  return [topLeft, topRight, bottomLeft, bottomRight];
}

/** The real detector.
 *
 * Pipeline: threshold the grayscale image, find the four solid corner markers,
 * solve one projective transform, decode the identity block, then sample every
 * answer bubble through that same transform. Any failure stops the page; no
 * bubble is guessed. Rotation, skew and perspective are handled by the
 * transform, not by special cases.
 */

export interface DetectorQuestionReading {
  questionReference: string;
  position: number;
  page: number;
  optionCount: number;
  fillRatios: number[];
  detectedOptions: number[];
  detectedOption: number | null;
  confidence: number;
  status: OmrDetectionStatus;
  reason: string | null;
}

export type DetectorResult =
  | {
      ok: true;
      pageNumber: number;
      token: string;
      markers: number;
      quality: Record<string, unknown>;
      readings: DetectorQuestionReading[];
    }
  | {
      ok: false;
      errorCode: OmrErrorCode;
      message: string;
      markers: number;
      quality: Record<string, unknown>;
    };

export interface DetectorInput {
  gray: Uint8Array;
  width: number;
  height: number;
  layout: OmrPageLayout;
  /** The printed sheet token. A scan of another sheet is refused. */
  expectedToken: string;
  /** The page this upload claims to be. */
  expectedPage?: number;
  thresholds?: DetectionThresholds;
}

type Quality = Record<string, unknown> & { threshold?: number };

function buildQuality(base: Quality, extra: { threshold?: number; [key: string]: unknown } = {}): Quality {
  return { ...base, ...extra };
}

function readIdentity(
  mask: Uint8Array,
  width: number,
  height: number,
  transform: Homography,
  layout: OmrPageLayout,
) {
  const block = layout.idBlock;
  const bitCount = block.columns * block.rows;
  const bits: boolean[] = [];
  for (let index = 0; index < bitCount; index += 1) {
    const center = idCellCenter(block, index);
    const darkness = sampleCanonicalDisc(mask, width, height, transform, center, block.cell * 0.32);
    bits.push(darkness >= 0.5);
  }
  return decodeIdBits(bits);
}

function readPage(
  input: DetectorInput,
  thresholds: DetectionThresholds,
  gray: Uint8Array,
  width: number,
  height: number,
): DetectorResult {
  const threshold = otsuThreshold(gray);
  const built = buildAssignment(gray, width, height, input.layout, threshold);
  if (!built.assignment) {
    return {
      ok: false,
      errorCode: 'alignment_failed',
      message: built.reason ?? 'The corner markers could not be located.',
      markers: built.markers.length,
      quality: { markerCount: built.markers.length, threshold },
    };
  }

  const mask = binarize(gray, threshold);
  const baseQuality: Quality = { markerCount: built.markers.length, markerAreas: [] };
  const attempts: { transform: Homography; markers: DarkComponent[]; quality: Quality }[] = [
    { transform: built.assignment.transform, markers: built.markers, quality: baseQuality },
  ];
  // Try flipped corner order (180-degree rotation).
  const flipped = cornerAssignment(built.assignment.markers);
  if (flipped) {
    // Reverse the corner order so the homography maps the canonical sheet
    // (bottom-left, bottom-right, top-left, top-right) to the new quad.
    const reversed = flipped.reverse();
    const transform = homographyFromPoints(
      input.layout.fiducials,
      reversed.map((marker) => ({ x: marker.centerX, y: marker.centerY })),
    );
    if (transform) {
      attempts.push({
        transform,
        markers: flipped,
        quality: { ...baseQuality, markerAreas: baseQuality.markerAreas },
      });
    }
  }

  let identity: ReturnType<typeof decodeIdBits> | null = null;
  let chosen = attempts[0]!;
  for (const attempt of attempts) {
    const decoded = readIdentity(mask, width, height, attempt.transform, input.layout);
    if (decoded.ok) {
      identity = decoded;
      chosen = attempt;
      break;
    }
    identity ??= decoded;
  }

  if (!identity || !identity.ok) {
    return {
      ok: false,
      errorCode: 'identity_failed',
      message: identity?.reason ?? 'The identity block could not be read.',
      markers: built.markers.length,
      quality: { markerCount: built.markers.length },
    };
  }

  if (identity.payload.token !== input.expectedToken) {
    return {
      ok: false,
      errorCode: 'wrong_sheet',
      message: 'This scan belongs to another printed sheet.',
      markers: built.markers.length,
      quality: { markerCount: built.markers.length },
    };
  }

  if (input.expectedPage !== undefined && identity.payload.page !== input.expectedPage) {
    return {
      ok: false,
      errorCode: 'page_mismatch',
      message: `This page is page ${identity.payload.page}, but page ${input.expectedPage} was expected.`,
      markers: built.markers.length,
      quality: { markerCount: built.markers.length },
    };
  }

  if (identity.payload.pageCount !== input.layout.pageCount) {
    return {
      ok: false,
      errorCode: 'page_mismatch',
      message: 'The printed page count does not match this sheet.',
      markers: built.markers.length,
      quality: { markerCount: built.markers.length },
    };
  }

  const readings: DetectorQuestionReading[] = [];
  for (const question of questionsOnPage(input.layout, identity.payload.page)) {
    const fillRatios = question.bubbles.map((bubble) =>
      Number(
        sampleCanonicalDisc(
          mask,
          width,
          height,
          chosen.transform,
          { x: bubble.x, y: bubble.y },
          OMR_LAYOUT.bubbleRadius * 0.58,
        ).toFixed(3),
      ),
    );
    const reading = readQuestion(fillRatios, thresholds);
    readings.push({
      questionReference: question.questionReference,
      position: question.position,
      page: question.page,
      optionCount: question.optionCount,
      fillRatios,
      detectedOptions: reading.candidates,
      detectedOption: reading.option,
      confidence: reading.confidence,
      status: reading.status,
      reason: reading.reason,
    });
  }

  return {
    ok: true,
    pageNumber: identity.payload.page,
    token: identity.payload.token,
    markers: built.markers.length,
    quality: { markerCount: built.markers.length, threshold },
    readings,
  };
}

export function detectOmrPage(input: DetectorInput): DetectorResult {
  const thresholds = input.thresholds ?? DEFAULT_DETECTION_THRESHOLDS;
  const thresholdIssues = validateThresholds(thresholds);
  if (thresholdIssues.length > 0) {
    return {
      ok: false,
      errorCode: 'processing_failed',
      message: thresholdIssues[0]!,
      markers: 0,
      quality: {},
    };
  }

  if (input.width < OMR_LIMITS.minImageWidth || input.height < OMR_LIMITS.minImageHeight) {
    return {
      ok: false,
      errorCode: 'image_too_small',
      message: 'The image is too small to read the bubbles reliably.',
      markers: 0,
      quality: {},
    };
  }

  if (input.gray.length !== input.width * input.height) {
    return {
      ok: false,
      errorCode: 'unreadable',
      message: 'The image buffer does not match its size.',
      markers: 0,
      quality: {},
    };
  }

  try {
    return readPage(input, thresholds, input.gray, input.width, input.height);
  } catch {
    return {
      ok: false,
      errorCode: 'processing_failed',
      message: 'Detection stopped unexpectedly. Try a clearer image.',
      markers: 0,
      quality: {},
    };
  }
}

/** One page per scan: each page needs its own upload so identity is checked. */
export function pagesOf(layout: OmrPageLayout): number[] {
  return Array.from({ length: layout.pageCount }, (_, index) => index + 1);
}

export function questionsForPage(layout: OmrPageLayout, page: number): OmrSheetQuestion[] {
  return questionsOnPage(layout, page);
}

export function medianMarkerArea(markers: DarkComponent[]): number {
  return median(markers.map((marker) => marker.area));
}
