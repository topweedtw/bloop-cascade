// @vitest-environment node
// Golden hashes for the procedural pixel art. If a sprite is redrawn on purpose, update the hash here
// after checking the new look in a screenshot; an unexpected change fails this test.
import { describe, expect, it } from 'vitest';
import { garbagePixels, jewelPixels } from '../src/ui/jewel-sprites';
import { stoneIndices } from '../src/ui/stone-wall';

/** FNV-1a 32-bit over the palette indices, as 8 hex digits. */
const hash = (pixels: Uint8Array): string => {
  let h = 0x811c9dc5;
  for (const value of pixels) h = Math.imul(h ^ value, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

describe('pixel art golden output', () => {
  it('keeps every jewel sprite stable', () => {
    expect([0, 1, 2, 3, 4].map(c => hash(jewelPixels(c)))).toEqual([
      '7a3ef810', 'aa97ee6f', '2445b0e8', 'c3476d18', '53741e72',
    ]);
  });
  it('keeps garbage bricks stable per cell', () => {
    expect(hash(garbagePixels(0, 0))).toBe('bc6a4323');
    expect(hash(garbagePixels(3, 7))).toBe('ebef628d');
  });
  it('keeps the stone wall tile stable', () => {
    expect(hash(stoneIndices())).toBe('7925b123');
  });
});
