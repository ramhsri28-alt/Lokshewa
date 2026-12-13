import { describe, expect, it, vi } from 'vitest';
import { insertOmrDetections } from '@services/database/omr-repository';

/**
 * The `examination_omr_detections.confidence` column is numeric(3,3), so a
 * perfectly certain detector reading of exactly 1 is rejected with
 * "numeric field overflow" (verified live against Supabase). Clear readings
 * from the detector do report 1, so the repository must clamp before insert.
 */
describe('insertOmrDetections confidence clamp', () => {
  function fakeClient(rows: unknown[]) {
    let captured: Array<{ confidence: number }> = [];
    const insert = vi.fn((value: unknown) => {
      captured = value as Array<{ confidence: number }>;
      return {
        select: vi.fn(async () => ({ data: rows, error: null })),
      };
    });
    const from = vi.fn(() => ({ insert }));
    return { client: { from } as never, getRows: () => captured };
  }

  it('clamps confidence 1 (and anything above 0.999) to 0.999', async () => {
    const { client, getRows } = fakeClient([]);
    await insertOmrDetections(client, 'scan-1', [
      {
        questionReference: 'q-1',
        position: 1,
        page: 1,
        detectedOptions: [1],
        detectedOption: 1,
        confidence: 1,
        status: 'clear',
        reason: null,
        fillRatios: [1, 0, 0, 0],
      },
      {
        questionReference: 'q-2',
        position: 2,
        page: 1,
        detectedOptions: [],
        detectedOption: null,
        confidence: 0.5,
        status: 'empty',
        reason: null,
        fillRatios: [0.1, 0.1, 0.1, 0.1],
      },
    ]);
    const rows = getRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]?.confidence).toBe(0.999);
    expect(rows[0]?.confidence).toBeLessThanOrEqual(0.999);
    // An already-storable value passes through unchanged.
    expect(rows[1]?.confidence).toBe(0.5);
  });
});
