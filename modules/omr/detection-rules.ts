import { OMR_LIMITS } from '../../shared/constants/omr';
import type { OmrDetectionStatus } from '../../shared/types/omr';

/**
 * How one question's filled bubbles are interpreted.
 *
 * The thresholds are technical settings, not examination rules. A mark between
 * the two thresholds is never accepted; it asks for a review. An erased or
 * re-marked answer stays uncertain until an official rule is verified.
 */

export interface DetectionThresholds {
  /** At or above this fill ratio a bubble is filled. */
  fill: number;
  /** Below this a bubble is treated as empty. Between the two it is uncertain. */
  possible: number;
  /** A clear mark below this confidence is still sent to review. */
  confidenceReviewBelow: number;
}

export const DEFAULT_DETECTION_THRESHOLDS: DetectionThresholds = {
  fill: OMR_LIMITS.fillThreshold,
  possible: OMR_LIMITS.possibleThreshold,
  confidenceReviewBelow: OMR_LIMITS.confidenceReviewBelow,
};

export interface QuestionReading {
  status: OmrDetectionStatus;
  /** Chosen option, only when the reading is clear. */
  option: number | null;
  /** Every option at or above the possible threshold, in order. */
  candidates: number[];
  confidence: number;
  reason: string | null;
}

export function validateThresholds(thresholds: DetectionThresholds): string[] {
  const issues: string[] = [];
  if (!(thresholds.fill > thresholds.possible)) {
    issues.push('The filled threshold must be larger than the possible threshold.');
  }
  if (thresholds.possible < 0.05 || thresholds.fill > 0.95) {
    issues.push('The thresholds must leave room between empty and filled.');
  }
  if (thresholds.confidenceReviewBelow < 0 || thresholds.confidenceReviewBelow > 1) {
    issues.push('The confidence threshold must be between 0 and 1.');
  }
  return issues;
}

/**
 * Read one question from its per-option fill ratios (index 0 is option 1).
 * A ratio at or above `fill` is filled; a ratio between `possible` and `fill`
 * is a partial mark. Anything else is empty.
 */
export function readQuestion(
  fills: readonly number[],
  thresholds: DetectionThresholds = DEFAULT_DETECTION_THRESHOLDS,
): QuestionReading {
  const clamped = fills.map((value) => Math.max(0, Math.min(1, value)));
  const candidates = clamped
    .map((value, index) => ({ option: index + 1, value }))
    .filter((entry) => entry.value >= thresholds.possible)
    .sort((left, right) => right.value - left.value);

  const filled = candidates.filter((entry) => entry.value >= thresholds.fill);
  const partial = candidates.filter((entry) => entry.value < thresholds.fill);
  const top = candidates[0];

  if (candidates.length === 0) {
    return {
      status: 'empty',
      option: null,
      candidates: [],
      confidence: 1,
      reason: 'No bubble reached the possible threshold.',
    };
  }

  if (filled.length >= 2) {
    return {
      status: 'multiple',
      option: null,
      candidates: candidates.map((entry) => entry.option),
      confidence: Math.min(...filled.map((entry) => entry.value)),
      reason: 'More than one bubble is filled. The answer is not read as one option.',
    };
  }

  if (filled.length === 1 && partial.length === 0) {
    const chosen = filled[0]!;
    const runnerUp = candidates[1]?.value ?? 0;
    const strength = (chosen.value - thresholds.fill) / Math.max(1e-6, 1 - thresholds.fill);
    const separation = 1 - runnerUp / Math.max(1e-6, thresholds.possible);
    const confidence = Math.max(
      0,
      Math.min(0.999, 0.55 + 0.3 * Math.min(1, strength) + 0.15 * Math.max(0, Math.min(1, separation))),
    );
    return {
      status: 'clear',
      option: chosen.option,
      candidates: [chosen.option],
      confidence: Number(confidence.toFixed(3)),
      reason: null,
    };
  }

  if (filled.length === 1 && partial.length > 0) {
    return {
      status: 'uncertain',
      option: filled[0]!.option,
      candidates: candidates.map((entry) => entry.option),
      confidence: 0.5,
      reason: 'One bubble is filled and another is partly marked. It is not read as a final answer.',
    };
  }

  const best = top!;
  return {
    status: 'uncertain',
    option: null,
    candidates: candidates.map((entry) => entry.option),
    confidence: Math.max(
      0,
      Math.min(0.49, best.value / Math.max(1e-6, thresholds.fill) / 2),
    ),
    reason: 'A mark is present but it is too light or too small to accept.',
  };
}

/** A reading needs a human decision when it cannot be accepted as it is. */
export function needsReview(reading: QuestionReading, thresholds: DetectionThresholds): boolean {
  if (reading.status === 'clear') return reading.confidence < thresholds.confidenceReviewBelow;
  if (reading.status === 'empty') return false;
  return true;
}

/** An invalid or unclear mark must be resolved before evaluation. */
export function blocksEvaluation(reading: QuestionReading, thresholds: DetectionThresholds): boolean {
  return needsReview(reading, thresholds);
}
