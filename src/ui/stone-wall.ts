/**
 * Procedural red-brown stone wall texture (128x128, seamlessly tileable).
 * The pixel generation is pure (no DOM) so it can be unit-tested; only `applyStoneWall` touches the document.
 *
 * Layout: four horizontal bands of irregular height, each cut into irregular blocks (running bond, every band has its own
 * offset). Blocks are red-brown or tan with diagonal stroke shading, a light top/left edge and a dark mortar seam on the
 * bottom/right. Band heights sum to 128 and each band's block widths sum to 128, with blocks wrapping around the edge,
 * so the tile repeats without a visible seam.
 */

export const STONE_SIZE = 128;

/** Palette indices used by `stoneIndices`. */
export const STONE = {
  mortar: 0, deep: 1, redDark: 2, red: 3, redLight: 4, tanDark: 5, tan: 6, tanLight: 7, chip: 8,
} as const;

/** Hex colours, indexed by `STONE.*`. Main hues: #8a3a22 red-brown, #a8683a brown, #4a1e10 deep brown. */
export const STONE_PALETTE: readonly string[] = [
  '#2b1008', // 0 mortar seam
  '#4a1e10', // 1 deep brown
  '#6c2c18', // 2 red shadow stroke
  '#8a3a22', // 3 red-brown base
  '#a44c2c', // 4 red light stroke / edge
  '#82502c', // 5 tan shadow stroke
  '#a8683a', // 6 brown base
  '#c58a52', // 7 tan light stroke / edge
  '#dcae78', // 8 chipped highlight speck
];

const BAND_HEIGHTS = [30, 34, 30, 34] as const;
const MIN_BLOCK = 23;
const MAX_BLOCK = 46;
const STROKE_PERIOD = 7;

/** Small deterministic PRNG (mulberry32) so the texture is identical on every start. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Block widths for one band: they sum to exactly STONE_SIZE and none is below MIN_BLOCK. */
function bandWidths(random: () => number): number[] {
  const widths: number[] = [];
  let left = STONE_SIZE;
  while (left > MAX_BLOCK + MIN_BLOCK) {
    const w = MIN_BLOCK + Math.floor(random() * (MAX_BLOCK - MIN_BLOCK + 1));
    widths.push(w);
    left -= w;
  }
  // `left` is now in (MIN_BLOCK, MAX_BLOCK + MIN_BLOCK]; split it in two when it is too long for one block.
  if (left > MAX_BLOCK) {
    const first = Math.floor(left / 2);
    widths.push(first, left - first);
  } else {
    widths.push(left);
  }
  return widths;
}

/** Palette index (see `STONE`) for every pixel of the tile, row-major, STONE_SIZE x STONE_SIZE. */
export function stoneIndices(seed = 0x57a11): Uint8Array {
  const random = rng(seed);
  const out = new Uint8Array(STONE_SIZE * STONE_SIZE);
  let bandTop = 0;
  BAND_HEIGHTS.forEach(bandHeight => {
    const widths = bandWidths(random);
    const offset = Math.floor(random() * STONE_SIZE);
    let start = offset;
    for (const width of widths) {
      const red = random() < 0.5;
      const phase = Math.floor(random() * STROKE_PERIOD);
      const slant = random() < 0.5 ? 1 : -1;
      const [dark, base, light] = red ? [STONE.redDark, STONE.red, STONE.redLight] : [STONE.tanDark, STONE.tan, STONE.tanLight];
      for (let ly = 0; ly < bandHeight; ly++) {
        for (let lx = 0; lx < width; lx++) {
          const x = (start + lx) % STONE_SIZE;
          const y = bandTop + ly;
          let color: number = base;
          if (lx >= width - 2 || ly >= bandHeight - 2) color = STONE.mortar;
          else if (lx === 0 || ly === 0) color = light;
          else if (lx === width - 3 || ly === bandHeight - 3) color = red ? STONE.deep : dark;
          else {
            const v = (((lx * slant + ly) % STROKE_PERIOD) + STROKE_PERIOD + phase) % STROKE_PERIOD;
            const noise = random();
            if (v < 2) color = noise < 0.12 ? base : dark;
            else if (v === 4) color = noise < 0.2 ? base : light;
            else if (noise < 0.03) color = STONE.chip;
            else if (noise < 0.06) color = dark;
          }
          out[y * STONE_SIZE + x] = color;
        }
      }
      start = (start + width) % STONE_SIZE;
    }
    bandTop += bandHeight;
  });
  return out;
}

/** RGBA bytes for the tile (opaque), ready for `ImageData`. */
export function stoneRgba(seed?: number): Uint8ClampedArray<ArrayBuffer> {
  const rgb = STONE_PALETTE.map(hex => [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)] as const);
  const indices = stoneIndices(seed);
  const out = new Uint8ClampedArray(indices.length * 4);
  indices.forEach((index, i) => {
    const [r, g, b] = rgb[index]!;
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = 255;
  });
  return out;
}

/** Draws the tile on a canvas and returns it as a PNG data URL, or null when canvas is unavailable. */
export function stoneDataUrl(seed?: number): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = STONE_SIZE;
  canvas.height = STONE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(stoneRgba(seed), STONE_SIZE, STONE_SIZE), 0, 0);
  return canvas.toDataURL('image/png');
}

/** Sets the CSS variable `--stone` (a `url(...)` value) on the root element. Does nothing if canvas is unavailable. */
export function applyStoneWall(root: HTMLElement = document.documentElement): void {
  const url = stoneDataUrl();
  if (url) root.style.setProperty('--stone', `url("${url}")`);
}
