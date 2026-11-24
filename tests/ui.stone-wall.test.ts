// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { STONE, STONE_PALETTE, STONE_SIZE, stoneIndices, stoneRgba } from '../src/ui/stone-wall';

const at = (pixels: Uint8Array, x: number, y: number): number => pixels[y * STONE_SIZE + x]!;

describe('stone wall texture pixels', () => {
  const pixels = stoneIndices();

  it('is a 128x128 grid using only palette indices', () => {
    expect(STONE_SIZE).toBe(128);
    expect(pixels).toHaveLength(STONE_SIZE * STONE_SIZE);
    for (const index of pixels) expect(index).toBeLessThan(STONE_PALETTE.length);
  });

  it('is deterministic for a seed and differs between seeds', () => {
    expect(Array.from(stoneIndices(7))).toEqual(Array.from(stoneIndices(7)));
    expect(Array.from(stoneIndices(7))).not.toEqual(Array.from(stoneIndices(8)));
  });

  it('uses red-brown, brown and deep-brown tones plus dark seams', () => {
    const used = new Set(pixels);
    for (const index of [STONE.mortar, STONE.red, STONE.redDark, STONE.redLight, STONE.tan, STONE.tanDark, STONE.tanLight]) expect(used.has(index)).toBe(true);
    const palette = STONE_PALETTE.map(hex => hex.toLowerCase());
    expect(palette).toContain('#8a3a22');
    expect(palette).toContain('#a8683a');
    expect(palette).toContain('#4a1e10');
  });

  it('has a sensible share of mortar seam pixels', () => {
    const mortar = pixels.filter(index => index === STONE.mortar).length / pixels.length;
    expect(mortar).toBeGreaterThan(0.08);
    expect(mortar).toBeLessThan(0.25);
  });

  it('tiles: the bottom edge is a full seam and each band edge has seams in every column', () => {
    for (let x = 0; x < STONE_SIZE; x++) {
      expect(at(pixels, x, STONE_SIZE - 1)).toBe(STONE.mortar);
      expect(at(pixels, x, STONE_SIZE - 2)).toBe(STONE.mortar);
    }
    // Every row contains a vertical seam (2px wide), including the wrap-around column pair 127/0 for blocks crossing the edge.
    for (let y = 0; y < STONE_SIZE; y++) {
      let seams = 0;
      for (let x = 0; x < STONE_SIZE; x++) if (at(pixels, x, y) === STONE.mortar) seams++;
      expect(seams).toBeGreaterThanOrEqual(2 * 2);
    }
  });

  it('wraps blocks across the left/right edge without a one-pixel break in the seam', () => {
    for (let y = 0; y < STONE_SIZE; y++) {
      const wrapSeam = at(pixels, STONE_SIZE - 1, y) === STONE.mortar && at(pixels, 0, y) === STONE.mortar;
      if (at(pixels, STONE_SIZE - 1, y) === STONE.mortar && !wrapSeam) {
        // a seam that touches the right edge is 2px wide, so the pixel to its left must also be seam
        expect(at(pixels, STONE_SIZE - 2, y)).toBe(STONE.mortar);
      }
      if (at(pixels, 0, y) === STONE.mortar && !wrapSeam) expect(at(pixels, 1, y)).toBe(STONE.mortar);
    }
  });

  it('produces opaque RGBA for the same pixels', () => {
    const rgba = stoneRgba();
    expect(rgba).toHaveLength(STONE_SIZE * STONE_SIZE * 4);
    expect(rgba[3]).toBe(255);
    expect(Array.from(rgba.slice(0, 3))).toEqual([
      Number.parseInt(STONE_PALETTE[pixels[0]!]!.slice(1, 3), 16),
      Number.parseInt(STONE_PALETTE[pixels[0]!]!.slice(3, 5), 16),
      Number.parseInt(STONE_PALETTE[pixels[0]!]!.slice(5, 7), 16),
    ]);
  });
});
