import { deflateSync } from 'node:zlib';
import { OMR_LAYOUT, OMR_PAGE } from '@shared/constants/omr';
import type { OmrPageLayout } from '@shared/types/omr';
import { encodeIdBits } from '@modules/omr/id-block';
import { idCellCenter, questionsOnPage } from '@modules/omr/layout';
import { applyHomography, homographyFromPoints, polygonArea } from '@modules/omr/image';

/**
 * Deterministic renderer for detector tests.
 *
 * It draws the same canonical geometry the PDF writer prints, then maps it
 * through a chosen projective transform. Photos and rotated scans can therefore
 * be tested without committing binary fixtures.
 */

export type MarkMode = 'full' | 'half' | 'light';

export interface RenderMark {
  position: number;
  option: number;
  mode?: MarkMode;
}

export type SheetTransform = 'identity' | 'rotate' | 'perspective' | 'skew' | 'upside-down';

export interface RenderOptions {
  layout: OmrPageLayout;
  token: string;
  page: number;
  width?: number;
  height?: number;
  marks?: RenderMark[];
  transform?: SheetTransform;
  noise?: number;
  missingMarkers?: number[];
  damagedIdentity?: boolean;
}

export interface RenderedPage {
  gray: Uint8Array;
  width: number;
  height: number;
}

function destinationCorner(
  transform: SheetTransform,
  index: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const margin = Math.min(width, height) * 0.06;
  const corners = [
    { x: margin, y: margin },
    { x: width - margin, y: margin },
    { x: margin, y: height - margin },
    { x: width - margin, y: height - margin },
  ];
  const center = { x: width / 2, y: height / 2 };
  const rotate = (point: { x: number; y: number }, degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    return {
      x: center.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: center.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  };
  const corner = corners[index]!;

  switch (transform) {
    case 'rotate':
      return rotate(corner, 5);
    case 'upside-down':
      return rotate(corner, 180);
    case 'skew':
      return { x: corner.x + (corner.y / height) * width * 0.05, y: corner.y };
    case 'perspective':
      return {
        x: corner.x + (index === 1 || index === 3 ? width * 0.03 : 0),
        y: corner.y + (index >= 2 ? height * 0.04 : 0),
      };
    default:
      return corner;
  }
}

function blend(
  gray: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  coverage: number,
): void {
  if (x < 0 || y < 0 || x >= width || y >= height || coverage <= 0) return;
  const ink = 40;
  const value = Math.round(255 - Math.min(1, coverage) * (255 - ink));
  const index = y * width + x;
  if (value < (gray[index] ?? 255)) gray[index] = value;
}

export function renderOmrPage(options: RenderOptions): RenderedPage {
  const width = options.width ?? 1240;
  const height = options.height ?? 1754;
  const transformKind = options.transform ?? 'identity';
  const gray = new Uint8Array(width * height).fill(255);
  const marks = new Map<string, MarkMode>();
  for (const mark of options.marks ?? []) {
    marks.set(`${mark.position}:${mark.option}`, mark.mode ?? 'full');
  }
  const missing = new Set(options.missingMarkers ?? []);

    const destinationQuad = [0, 1, 2, 3].map((index) =>
    destinationCorner(transformKind, index, width, height),
  );
  // Canonical origin is bottom left. Destination corners are top left, top right,
  // bottom left, bottom right in image space, so the source points pair up as
  // top-left, top-right, bottom-left, bottom-right of the page.
  const sourcePoints = [
    { x: 0, y: OMR_PAGE.height },
    { x: OMR_PAGE.width, y: OMR_PAGE.height },
    { x: 0, y: 0 },
    { x: OMR_PAGE.width, y: 0 },
  ];
  const forward = homographyFromPoints(
    sourcePoints,
    destinationQuad,
  );
  const inverse = homographyFromPoints(
    destinationQuad,
    sourcePoints,
  );
  if (!forward || !inverse) throw new Error('test geometry is degenerate');
  // destinationQuad is in correspondence order (TL, TR, BL, BR), which is not
  // perimeter order, so sort a copy around its centroid just for the area check.
  const quadCentroid = destinationQuad.reduce(
    (sum, point) => ({ x: sum.x + point.x / 4, y: sum.y + point.y / 4 }),
    { x: 0, y: 0 },
  );
  const quadPerimeter = [...destinationQuad].sort(
    (a, b) =>
      Math.atan2(a.y - quadCentroid.y, a.x - quadCentroid.x) -
      Math.atan2(b.y - quadCentroid.y, b.x - quadCentroid.x),
  );
  if (polygonArea(quadPerimeter) < width * height * 0.2) {
    throw new Error('test geometry is too small');
  }

  const drawCanonicalRect = (
    centerX: number,
    centerY: number,
    sizeX: number,
    sizeY: number,
  ): void => {
    const corners = [
      { x: centerX - sizeX / 2, y: centerY - sizeY / 2 },
      { x: centerX + sizeX / 2, y: centerY - sizeY / 2 },
      { x: centerX - sizeX / 2, y: centerY + sizeY / 2 },
      { x: centerX + sizeX / 2, y: centerY + sizeY / 2 },
    ].map((point) => applyHomography(forward, point)!);
    const minX = Math.max(0, Math.floor(Math.min(...corners.map((point) => point.x))) - 1);
    const maxX = Math.min(width - 1, Math.ceil(Math.max(...corners.map((point) => point.x))) + 1);
    const minY = Math.max(0, Math.floor(Math.min(...corners.map((point) => point.y))) - 1);
    const maxY = Math.min(height - 1, Math.ceil(Math.max(...corners.map((point) => point.y))) + 1);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const canonical = applyHomography(inverse, { x: x + 0.5, y: y + 0.5 });
        if (!canonical) continue;
        if (
          canonical.x >= centerX - sizeX / 2 &&
          canonical.x <= centerX + sizeX / 2 &&
          canonical.y >= centerY - sizeY / 2 &&
          canonical.y <= centerY + sizeY / 2
        ) {
          blend(gray, width, height, x, y, 1);
        }
      }
    }
  };

  const drawCanonicalDisc = (
    centerX: number,
    centerY: number,
    radius: number,
    mode: MarkMode | 'none',
  ): void => {
    const effectiveRadius = mode === 'light' ? radius * 0.45 : radius;
    const corners = [
      { x: centerX - radius, y: centerY - radius },
      { x: centerX + radius, y: centerY - radius },
      { x: centerX - radius, y: centerY + radius },
      { x: centerX + radius, y: centerY + radius },
    ].map((point) => applyHomography(forward, point)!);
    const minX = Math.max(0, Math.floor(Math.min(...corners.map((point) => point.x))) - 2);
    const maxX = Math.min(width - 1, Math.ceil(Math.max(...corners.map((point) => point.x))) + 2);
    const minY = Math.max(0, Math.floor(Math.min(...corners.map((point) => point.y))) - 2);
    const maxY = Math.min(height - 1, Math.ceil(Math.max(...corners.map((point) => point.y))) + 2);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const canonical = applyHomography(inverse, { x: x + 0.5, y: y + 0.5 });
        if (!canonical) continue;

        // Outline of the empty bubble, like the printed circle.
        const distance = Math.hypot(canonical.x - centerX, canonical.y - centerY);
        if (mode === 'none') {
          if (distance <= radius && distance >= radius - 0.9) {
            blend(gray, width, height, x, y, 0.85);
          }
          continue;
        }
        if (distance <= radius && distance >= radius - 0.9) {
          blend(gray, width, height, x, y, 0.85);
          continue;
        }
        if (mode === 'half') {
          const inHalf =
            canonical.y >= centerY - radius && canonical.y <= centerY + radius && canonical.y <= centerY;
          if (distance <= radius && inHalf) blend(gray, width, height, x, y, 1);
          continue;
        }
        if (mode === 'light') {
          // Light marks are fainter; use reduced coverage so they are uncertain.
          if (distance <= effectiveRadius * 0.85) blend(gray, width, height, x, y, 0.5);
          continue;
        }
        if (distance <= radius) blend(gray, width, height, x, y, 1);
      }
    }
  };

  // Corner markers.
  options.layout.fiducials.forEach((marker, index) => {
    if (missing.has(index)) return;
    drawCanonicalRect(marker.x, marker.y, OMR_LAYOUT.fiducialSize, OMR_LAYOUT.fiducialSize);
  });

  // Identity cells.
  const bits = encodeIdBits({
    token: options.token,
    page: options.page,
    pageCount: options.layout.pageCount,
  });
  const block = options.layout.idBlock;
  for (let index = 0; index < bits.length; index += 1) {
    if (bits[index] !== '1') continue;
    const center = idCellCenter(block, index);
    if (options.damagedIdentity && index > 0 && index < 12) continue;
    drawCanonicalRect(center.x, center.y, block.cell, block.cell);
  }

  for (const question of questionsOnPage(options.layout, options.page)) {
    const label = `${question.position}`;
    // A short dark label, only for realism. The detector does not read it.
    drawCanonicalRect(
      OMR_LAYOUT.gridLeft + Math.floor(((question.position - 1) % options.layout.questionsPerPage) / OMR_LAYOUT.rowsPerPage) * OMR_LAYOUT.columnWidth + label.length * 1.5,
      question.bubbles[0]!.y,
      8,
      3,
    );
    for (const bubble of question.bubbles) {
      const mode = marks.get(`${question.position}:${bubble.option}`) ?? 'none';
      drawCanonicalDisc(bubble.x, bubble.y, OMR_LAYOUT.bubbleRadius, mode);
    }
  }

  if (options.noise && options.noise > 0) {
    let state = 12345;
    for (let index = 0; index < gray.length; index += 1) {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      const jitter = ((state % (options.noise * 2 + 1)) - options.noise) | 0;
      gray[index] = Math.max(0, Math.min(255, (gray[index] ?? 255) + jitter));
    }
  }

  return { gray, width, height };
}

// ---- Minimal PNG encoder so tests exercise the real image decoder ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBytes = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBytes, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

export function encodePng(gray: Uint8Array, width: number, height: number): Uint8Array {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width + 1)] = 0;
    raw.set(gray.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // grayscale
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}
