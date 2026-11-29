// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  GARBAGE_PALETTE, JEWEL_COLORS, JEWEL_PALETTES, SPRITE_SIZE, garbagePixels, jewelGrid, jewelPalette, jewelPixels, normalizeColor,
} from '../src/ui/jewel-sprites';

const key = (pixels: Uint8Array): string => Array.from(pixels).join(',');
const colors = [0, 1, 2, 3, 4];

describe('jewel sprite pixel data', () => {
  it('gives every colour a 16x16 grid and 256 pixels', () => {
    for (const c of colors) {
      const grid = jewelGrid(c);
      expect(grid).toHaveLength(SPRITE_SIZE);
      for (const row of grid) expect(row).toHaveLength(SPRITE_SIZE);
      expect(jewelPixels(c)).toHaveLength(SPRITE_SIZE * SPRITE_SIZE);
    }
  });

  it('only uses palette indices that exist and has outline, body and highlight pixels', () => {
    for (const c of colors) {
      const palette = jewelPalette(c);
      const pixels = jewelPixels(c);
      for (const slot of pixels) expect(slot).toBeLessThan(palette.length);
      const used = new Set(pixels);
      for (const slot of [1, 2, 3, 4, 5, 6]) expect(used.has(slot), `colour ${c} slot ${slot}`).toBe(true);
      for (let slot = 1; slot < palette.length; slot++) expect(palette[slot]).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(JEWEL_PALETTES).toHaveLength(JEWEL_COLORS);
  });

  it('draws five different shapes and five different colour sets', () => {
    expect(new Set(colors.map(c => key(jewelPixels(c)))).size).toBe(5);
    const silhouettes = colors.map(c => key(jewelPixels(c).map(slot => (slot === 0 ? 0 : 1))));
    expect(new Set(silhouettes).size).toBe(5);
    expect(new Set(colors.map(c => jewelPalette(c)[2])).size).toBe(5);
  });

  it('keeps the corners of round, rounded and octagonal jewels transparent but fills the square cut', () => {
    const at = (c: number, x: number, y: number): number => jewelPixels(c)[y * SPRITE_SIZE + x]!;
    expect(at(0, 0, 0)).toBe(0);
    expect(at(2, 0, 0)).toBe(0);
    expect(at(3, 1, 1)).toBe(0);
    expect(at(1, 1, 0)).not.toBe(0);
    expect(at(1, 0, 1)).not.toBe(0);
  });

  it('wraps colour indices with modulo 5', () => {
    expect(normalizeColor(5)).toBe(0);
    expect(normalizeColor(7)).toBe(2);
    expect(normalizeColor(-1)).toBe(4);
    for (const c of colors) {
      expect(key(jewelPixels(c + 5))).toBe(key(jewelPixels(c)));
      expect(key(jewelPixels(c + 10))).toBe(key(jewelPixels(c)));
    }
  });
});

function relLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [relLuminance(a), relLuminance(b)].sort((m, n) => n - m);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('garbage brick pixel data', () => {
  it('is 16x16 with palette indices in range', () => {
    const pixels = garbagePixels(2, 5);
    expect(pixels).toHaveLength(SPRITE_SIZE * SPRITE_SIZE);
    for (const slot of pixels) expect(slot).toBeLessThan(GARBAGE_PALETTE.length);
  });

  it('is deterministic for the same cell', () => {
    for (const [x, y] of [[0, 1], [3, 7], [5, 12]] as const) expect(key(garbagePixels(x, y))).toBe(key(garbagePixels(x, y)));
  });

  it('varies between cells', () => {
    const variants = new Set<string>();
    for (let x = 0; x < 6; x++) for (let y = 1; y <= 12; y++) variants.add(key(garbagePixels(x, y)));
    expect(variants.size).toBeGreaterThan(60);
  });

  it('has cracks plus dark red and bright red specks', () => {
    for (const [x, y] of [[0, 1], [4, 9], [2, 12]] as const) {
      const used = new Set(garbagePixels(x, y));
      for (const slot of [1, 2, 4, 6, 7]) expect(used.has(slot), `cell ${x},${y} slot ${slot}`).toBe(true);
    }
  });

  it('keeps red specks readable against the brick body and still red', () => {
    for (const speck of [6, 7]) {
      for (const body of [2, 3]) {
        const ratio = contrast(GARBAGE_PALETTE[speck]!, GARBAGE_PALETTE[body]!);
        expect(ratio, `slot ${speck} vs slot ${body}`).toBeGreaterThanOrEqual(3.0);
      }
      const hex = GARBAGE_PALETTE[speck]!;
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
      expect(r, `slot ${speck} R is max`).toBeGreaterThanOrEqual(Math.max(g, b));
      expect(r, `slot ${speck} R >= 2G`).toBeGreaterThanOrEqual(2 * g);
      expect(r, `slot ${speck} R >= 2B`).toBeGreaterThanOrEqual(2 * b);
    }
  });
});
