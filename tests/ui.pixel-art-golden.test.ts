// @vitest-environment node
// Golden hashes for the procedural pixel art. If a sprite is redrawn on purpose, update the hash here
// after checking the new look in a screenshot; an unexpected change fails this test.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { garbagePixels, jewelPixels } from '../src/ui/jewel-sprites';
import { stoneIndices } from '../src/ui/stone-wall';

const hash = (pixels: Uint8Array): string => createHash('sha256').update(pixels).digest('hex').slice(0, 16);

describe('pixel art golden output', () => {
  it('keeps every jewel sprite stable', () => {
    expect([0, 1, 2, 3, 4].map(c => hash(jewelPixels(c)))).toEqual([
      '5ab7eb7dfb44e912', '6f0954f3f45ff6a3', 'c8fb0b33125ba3c7', '95984591a0fdddb2', 'a8fd2c9fa9acdd4e',
    ]);
  });
  it('keeps garbage bricks stable per cell', () => {
    expect(hash(garbagePixels(0, 0))).toBe('fcb82543a5d291a5');
    expect(hash(garbagePixels(3, 7))).toBe('4f820ca6d56d43c6');
  });
  it('keeps the stone wall tile stable', () => {
    expect(hash(stoneIndices())).toBe('aa3ff0b3573425cb');
  });
});
