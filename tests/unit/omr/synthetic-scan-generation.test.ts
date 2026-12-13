import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { buildPageLayout } from '@modules/omr/layout';
import { detectOmrPage } from '@modules/omr/detector';
import { encodePng, renderOmrPage } from '@modules/omr/render-sheet';
import { toGrayscale } from '@modules/omr/image';

/**
 * Deterministic synthetic-scan verification (no live camera): renders the
 * canonical sheet with known marks, then runs it through the same decoder the
 * upload route uses. This mirrors the live printed-flow check performed via
 * the API with the same renderer. Physical camera verification stays pending.
 */
describe('synthetic scan generation', () => {
  it('renders known marks and detects them back', async () => {
    const token = 'JQR6N53X00R9';
    const layout = buildPageLayout(
      Array.from({ length: 4 }, (_, index) => ({
        questionReference: `q-${index + 1}`,
        questionVersionId: `v-${index + 1}`,
        optionCount: 4,
      })),
    );
    const marks = [
      { position: 1, option: 1 },
      { position: 2, option: 2 },
      { position: 3, option: 3 },
      // Q4 intentionally left empty.
    ];
    const rendered = renderOmrPage({ layout, token, page: 1, marks });
    const png = encodePng(rendered.gray, rendered.width, rendered.height);
    const decoded = await sharp(Buffer.from(png))
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const gray = toGrayscale(
      new Uint8Array(decoded.data),
      decoded.info.width,
      decoded.info.height,
      decoded.info.channels,
    );
    const result = detectOmrPage({
      gray,
      width: decoded.info.width,
      height: decoded.info.height,
      layout,
      expectedToken: token,
      expectedPage: 1,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byPosition = new Map(result.readings.map((reading) => [reading.position, reading]));
    expect(byPosition.get(1)?.detectedOption).toBe(1);
    expect(byPosition.get(2)?.detectedOption).toBe(2);
    expect(byPosition.get(3)?.detectedOption).toBe(3);
    expect(byPosition.get(4)?.status).toBe('empty');
  });
});
