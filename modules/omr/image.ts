/**
 * Small image operations used by the OMR detector.
 *
 * These run on a grayscale buffer that was already decoded and resized by
 * `sharp`. Nothing here guesses: a missing marker, a bad checksum or an unclear
 * bubble is reported as an error or as an uncertain detection.
 */

export interface DarkComponent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  fillRatio: number;
}

export function toGrayscale(
  data: Uint8Array,
  width: number,
  height: number,
  channels: number,
): Uint8Array {
  if (channels === 1) return data.slice(0, width * height);
  const gray = new Uint8Array(width * height);
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * channels;
    const red = data[offset] ?? 0;
    const green = data[offset + 1] ?? red;
    const blue = data[offset + 2] ?? red;
    gray[index] = Math.round(0.299 * red + 0.587 * green + 0.114 * blue);
  }
  return gray;
}

/** Otsu's method. Deterministic and dependency free. */
export function otsuThreshold(gray: Uint8Array): number {
  const histogram = new Array<number>(256).fill(0);
  for (const value of gray) histogram[value] = (histogram[value] ?? 0) + 1;

  const total = gray.length;
  let sum = 0;
  for (let value = 0; value < 256; value += 1) sum += value * (histogram[value] ?? 0);

  let sumBackground = 0;
  let weightBackground = 0;
  let best = 0;
  let bestVariance = -1;

  for (let value = 0; value < 256; value += 1) {
    weightBackground += histogram[value] ?? 0;
    if (weightBackground === 0) continue;
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;

    sumBackground += value * (histogram[value] ?? 0);
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance =
      weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      best = value;
    }
  }
  return best;
}

/** 1 means dark (ink), 0 means light (paper). */
export function binarize(gray: Uint8Array, threshold: number): Uint8Array {
  const mask = new Uint8Array(gray.length);
  for (let index = 0; index < gray.length; index += 1) {
    mask[index] = (gray[index] ?? 255) <= threshold ? 1 : 0;
  }
  return mask;
}

/**
 * Connected dark regions, 4-neighbour, iterative so a large page cannot overflow
 * the call stack. Components below `minArea` are ignored.
 */
export function findDarkComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minArea = 20,
): DarkComponent[] {
  const seen = new Uint8Array(mask.length);
  const components: DarkComponent[] = [];
  const stack: number[] = [];

  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 1 || seen[start] === 1) continue;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let area = 0;

    stack.push(start);
    seen[start] = 1;

    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % width;
      const y = (index - x) / width;
      area += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;

      if (x > 0) {
        const left = index - 1;
        if (mask[left] === 1 && seen[left] === 0) {
          seen[left] = 1;
          stack.push(left);
        }
      }
      if (x + 1 < width) {
        const right = index + 1;
        if (mask[right] === 1 && seen[right] === 0) {
          seen[right] = 1;
          stack.push(right);
        }
      }
      if (y > 0) {
        const up = index - width;
        if (mask[up] === 1 && seen[up] === 0) {
          seen[up] = 1;
          stack.push(up);
        }
      }
      if (y + 1 < height) {
        const down = index + width;
        if (mask[down] === 1 && seen[down] === 0) {
          seen[down] = 1;
          stack.push(down);
        }
      }
    }

    if (area < minArea) continue;
    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    components.push({
      minX,
      minY,
      maxX,
      maxY,
      area,
      width: boxWidth,
      height: boxHeight,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
      fillRatio: area / (boxWidth * boxHeight),
    });
  }

  return components;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle]!;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export type Homography = readonly number[];

/**
 * Solve the projective transform that maps four source points to four
 * destination points. Returns null when the system is degenerate.
 */
export function homographyFromPoints(
  source: readonly { x: number; y: number }[],
  destination: readonly { x: number; y: number }[],
): Homography | null {
  if (source.length !== 4 || destination.length !== 4) return null;

  const matrix: number[][] = [];
  for (let index = 0; index < 4; index += 1) {
    const { x, y } = source[index]!;
    const { x: targetX, y: targetY } = destination[index]!;
    matrix.push([x, y, 1, 0, 0, 0, -x * targetX, -y * targetX, targetX]);
    matrix.push([0, 0, 0, x, y, 1, -x * targetY, -y * targetY, targetY]);
  }

  for (let column = 0; column < 8; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 8; row += 1) {
      if (Math.abs(matrix[row]![column]!) > Math.abs(matrix[pivot]![column]!)) pivot = row;
    }
    if (Math.abs(matrix[pivot]![column]!) < 1e-12) return null;
    if (pivot !== column) {
      const temporary = matrix[column]!;
      matrix[column] = matrix[pivot]!;
      matrix[pivot] = temporary;
    }

    const divisor = matrix[column]![column]!;
    for (let index = column; index <= 8; index += 1) {
      matrix[column]![index] = matrix[column]![index]! / divisor;
    }

    for (let row = 0; row < 8; row += 1) {
      if (row === column) continue;
      const factor = matrix[row]![column]!;
      if (factor === 0) continue;
      for (let index = column; index <= 8; index += 1) {
        matrix[row]![index] = matrix[row]![index]! - factor * matrix[column]![index]!;
      }
    }
  }

  const solution = matrix.map((row) => row[8]!);
  if (solution.some((value) => !Number.isFinite(value))) return null;
  return solution;
}

export function applyHomography(
  transform: Homography,
  point: { x: number; y: number },
): { x: number; y: number } | null {
  const denominator = transform[6]! * point.x + transform[7]! * point.y + 1;
  if (Math.abs(denominator) < 1e-9) return null;
  const x = (transform[0]! * point.x + transform[1]! * point.y + transform[2]!) / denominator;
  const y = (transform[3]! * point.x + transform[4]! * point.y + transform[5]!) / denominator;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/** Fraction of dark pixels inside a disc, sampled on integer pixels. */
export function sampleCanonicalDisc(
  mask: Uint8Array,
  width: number,
  height: number,
  transform: Homography,
  point: { x: number; y: number },
  radius: number,
): number {
  const mapped = applyHomography(transform, point);
  if (!mapped) return 0;
  if (mapped.x < 0 || mapped.y < 0 || mapped.x >= width || mapped.y >= height) return 0;
  // `radius` is in canonical points; convert to image pixels via the local
  // scale of the homography so sampling works at any photo resolution.
  const mappedX = applyHomography(transform, { x: point.x + radius, y: point.y });
  const mappedY = applyHomography(transform, { x: point.x, y: point.y + radius });
  const scaleX = mappedX ? Math.hypot(mappedX.x - mapped.x, mappedX.y - mapped.y) / radius : 1;
  const scaleY = mappedY ? Math.hypot(mappedY.x - mapped.x, mappedY.y - mapped.y) / radius : 1;
  const scale = (scaleX + scaleY) / 2;
  const effectiveRadius = Math.max(1.2, radius * (Number.isFinite(scale) && scale > 0 ? scale : 1));
  const left = Math.max(0, Math.floor(mapped.x - effectiveRadius));
  const right = Math.min(width - 1, Math.ceil(mapped.x + effectiveRadius));
  const top = Math.max(0, Math.floor(mapped.y - effectiveRadius));
  const bottom = Math.min(height - 1, Math.ceil(mapped.y + effectiveRadius));
  if (right < left || bottom < top) return 0;

  let dark = 0;
  let total = 0;
  const radiusSquared = effectiveRadius * effectiveRadius;

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const dx = x + 0.5 - mapped.x;
      const dy = y + 0.5 - mapped.y;
      if (dx * dx + dy * dy > radiusSquared) continue;
      total += 1;
      if (mask[y * width + x] === 1) dark += 1;
    }
  }

  return total === 0 ? 0 : dark / total;
}

/** Fraction of dark pixels inside a disc, sampled on integer pixels. */
export function sampleDiscDarkness(
  mask: Uint8Array,
  width: number,
  height: number,
  center: { x: number; y: number },
  radius: number,
): number {
  const left = Math.max(0, Math.floor(center.x - radius));
  const right = Math.min(width - 1, Math.ceil(center.x + radius));
  const top = Math.max(0, Math.floor(center.y - radius));
  const bottom = Math.min(height - 1, Math.ceil(center.y + radius));
  if (right < left || bottom < top) return 0;

  let dark = 0;
  let total = 0;
  const radiusSquared = radius * radius;

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const dx = x + 0.5 - center.x;
      const dy = y + 0.5 - center.y;
      if (dx * dx + dy * dy > radiusSquared) continue;
      total += 1;
      if (mask[y * width + x] === 1) dark += 1;
    }
  }

  return total === 0 ? 0 : dark / total;
}
/** Area of a quadrilateral, in square pixels. */
export function polygonArea(points: readonly { x: number; y: number }[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const next = points[(index + 1) % points.length]!;
    area += current.x * next.y - next.x * current.y;
  }
  return Math.abs(area) / 2;
}
