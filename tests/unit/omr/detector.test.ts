import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { buildPageLayout } from '@modules/omr/layout';
import { detectOmrPage } from '@modules/omr/detector';
import { readQuestion } from '@modules/omr/detection-rules';
import { randomOmrToken } from '@modules/omr/id-block';
import { toGrayscale } from '@modules/omr/image';
import { encodePng, renderOmrPage, type RenderMark, type SheetTransform } from '@modules/omr/render-sheet';

const token = 'ABCDEFGH1234';
const questions = Array.from({ length: 8 }, (_, index) => ({
  questionReference: `question-${index + 1}`,
  questionVersionId: `version-${index + 1}`,
  optionCount: 4,
}));
const layout = buildPageLayout(questions);

async function detect(
  marks: RenderMark[],
  options: {
    transform?: SheetTransform;
    expectedToken?: string;
    expectedPage?: number;
    width?: number;
    height?: number;
    missingMarkers?: number[];
    noise?: number;
    damagedIdentity?: boolean;
  } = {},
) {
  const rendered = renderOmrPage({
    layout,
    token,
    page: 1,
    marks,
    transform: options.transform,
    width: options.width,
    height: options.height,
    missingMarkers: options.missingMarkers,
    noise: options.noise,
    damagedIdentity: options.damagedIdentity,
  });
  // Go through the same decoder the server uses.
  const png = encodePng(rendered.gray, rendered.width, rendered.height);
  const decoded = await sharp(Buffer.from(png)).greyscale().raw().toBuffer({ resolveWithObject: true });
  const gray = toGrayscale(new Uint8Array(decoded.data), decoded.info.width, decoded.info.height, decoded.info.channels);
  return {
    result: detectOmrPage({
      gray,
      width: decoded.info.width,
      height: decoded.info.height,
      layout,
      expectedToken: options.expectedToken ?? token,
      expectedPage: options.expectedPage ?? 1,
    }),
    rendered,
  };
}

describe('OMR bubble reading', () => {
  it('accepts one clearly filled bubble', async () => {
    const { result } = await detect([{ position: 2, option: 3 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const reading = result.readings.find((row) => row.position === 2)!;
    expect(reading.status).toBe('clear');
    expect(reading.detectedOption).toBe(3);
    expect(reading.confidence).toBeGreaterThan(0.6);
  });

  it('reads an empty question as unanswered', async () => {
    const { result } = await detect([]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings.every((row) => row.status === 'empty')).toBe(true);
  });

  it('never accepts a half-filled bubble', async () => {
    const { result } = await detect([{ position: 1, option: 2, mode: 'half' }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[0]!.status).toBe('uncertain');
    expect(result.readings[0]!.detectedOption).toBeNull();
  });

  it('never accepts a light mark', async () => {
    const { result } = await detect([{ position: 3, option: 1, mode: 'light' }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[2]!.status).toBe('uncertain');
  });

  it('reports two filled bubbles as multiple', async () => {
    const { result } = await detect([
      { position: 4, option: 1 },
      { position: 4, option: 4 },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[3]!.status).toBe('multiple');
    expect(result.readings[3]!.detectedOption).toBeNull();
  });

  it('reports a filled bubble plus a partial mark as uncertain', async () => {
    const { result } = await detect([
      { position: 5, option: 2 },
      { position: 5, option: 3, mode: 'half' },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[4]!.status).toBe('uncertain');
  });

  it('reads all eight questions on the page', async () => {
    const marks: RenderMark[] = questions.map((_, index) => ({
      position: index + 1,
      option: (index % 4) + 1,
    }));
    const { result } = await detect(marks);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings).toHaveLength(8);
    for (const [index, reading] of result.readings.entries()) {
      expect(reading.status).toBe('clear');
      expect(reading.detectedOption).toBe((index % 4) + 1);
    }
  });
});

describe('classification boundaries', () => {
  it('treats the fill threshold as filled and just below it as uncertain', () => {
    expect(readQuestion([0.5, 0.02, 0, 0]).status).toBe('clear');
    expect(readQuestion([0.49, 0.02, 0, 0]).status).toBe('uncertain');
    expect(readQuestion([0.02, 0.01, 0, 0]).status).toBe('empty');
    expect(readQuestion([0.95, 0.01, 0, 0]).status).toBe('clear');
  });
});

describe('sheet photography conditions', () => {
  it('handles a rotated scan', async () => {
    const { result } = await detect([{ position: 1, option: 2 }], { transform: 'rotate' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[0]!.detectedOption).toBe(2);
  });

  it('handles a perspective-distorted photograph', async () => {
    const { result } = await detect([{ position: 6, option: 4 }], { transform: 'perspective' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[5]!.detectedOption).toBe(4);
  });

  it('handles skew and mild noise', async () => {
    const { result } = await detect([{ position: 7, option: 3 }], { transform: 'skew', noise: 12 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[6]!.detectedOption).toBe(3);
  });

  it('reads an upside-down sheet through the identity block', async () => {
    const { result } = await detect([{ position: 8, option: 1 }], { transform: 'upside-down' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[7]!.detectedOption).toBe(1);
  });

  it('rejects an image that is too small', async () => {
    const { result } = await detect([{ position: 1, option: 1 }], { width: 400, height: 560 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorCode).toBe('image_too_small');
  });

  it('rejects a page with a missing corner marker', async () => {
    const { result } = await detect([{ position: 1, option: 1 }], { missingMarkers: [2] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(['alignment_failed', 'identity_failed']).toContain(result.errorCode);
  });

  it('rejects another sheet token', async () => {
    const { result } = await detect([{ position: 1, option: 1 }], {
      expectedToken: randomOmrToken(() => 0.5),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorCode).toBe('wrong_sheet');
  });

  it('rejects the wrong page number', async () => {
    const { result } = await detect([{ position: 1, option: 1 }], { expectedPage: 2 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorCode).toBe('page_mismatch');
  });

  it('rejects a damaged identity block instead of guessing', async () => {
    const { result } = await detect([{ position: 1, option: 1 }], { damagedIdentity: true });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorCode).toBe('identity_failed');
  });
});
