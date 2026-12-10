/**
 * Procedural 16x16 pixel-art jewels and garbage bricks.
 *
 * The pixel data functions are pure (no DOM) so they can be unit-tested. The draw functions
 * render each sprite once into an off-screen canvas and then blit it with smoothing disabled.
 */

import { createRng } from '../core';

export const SPRITE_SIZE = 16;
export const JEWEL_COLORS = 5;

/**
 * Palette slots used by the jewel pixel data:
 * 0 transparent, 1 outline, 2 main, 3 light face, 4 dark face, 5 facet line, 6 white highlight.
 */
export const JEWEL_PALETTES: readonly (readonly string[])[] = [
  // 0 ruby (round)
  ['', '#3b0716', '#e5173f', '#ff6b86', '#94112f', '#ffc2cf', '#ffffff'],
  // 1 sapphire (square cut)
  ['', '#06153f', '#1f6bff', '#6fa8ff', '#123f9e', '#bcd7ff', '#ffffff'],
  // 2 topaz (rounded square)
  ['', '#4a3300', '#ffcf1a', '#ffe45c', '#b88400', '#fffbd0', '#ffffff'],
  // 3 amethyst (octagon)
  ['', '#2a0a45', '#a448f0', '#d595ff', '#5f1d9e', '#f0d4ff', '#ffffff'],
  // 4 emerald (step cut rectangle)
  ['', '#04301a', '#1fbf55', '#78ee9c', '#0d7236', '#caffdb', '#ffffff'],
];

/**
 * Shape grids. Characters: . transparent, O outline, M main, L light, D dark, F facet line, W white highlight.
 */
const JEWEL_GRIDS: readonly (readonly string[])[] = [
  // 0 ruby: round brilliant
  [
    '.....OOOOOO.....',
    '...OOLLLLMMOO...',
    '..OLLWWLLMMMMO..',
    '.OLLWWLLMMMMMMO.',
    '.OLLWLLFFMMMMDO.',
    'OLLLLFFMMMMMMDDO',
    'OLLLFMMFMMMMMDDO',
    'OLLFMMMMFMMMDDDO',
    'OMFFFFFFFFFFMDDO',
    'OMMFMMMMFMMDDDDO',
    'OMMMFMMFMMDDDDDO',
    '.OMMMFFMMDDDDDO.',
    '.ODMMMMMDDDDDDO.',
    '..ODDMMDDDDDDO..',
    '...OODDDDDDOO...',
    '.....OOOOOO.....',
  ],
  // 1 sapphire: square cut with an I-beam (工) facet pattern
  [
    '.OOOOOOOOOOOOOO.',
    'OLLLLLLLLLLLLLDO',
    'OLWWLLLLLLLLLDDO',
    'OLLMMMMMMMMMMDDO',
    'OLLMFFFFFFFFMDDO',
    'OLLMMMMFFMMMMDDO',
    'OLLMWMMFFMMMMDDO',
    'OLLMMMMFFMMMMDDO',
    'OLLMMMMFFMMMMDDO',
    'OLLMMMMFFMMMMDDO',
    'OLLMMMMFFMMMMDDO',
    'OLLMFFFFFFFFMDDO',
    'OLLMMMMMMMMMMDDO',
    'OLDDDDDDDDDDDDDO',
    'ODDDDDDDDDDDDDDO',
    '.OOOOOOOOOOOOOO.',
  ],
  // 2 topaz: rounded square with an outlined table
  [
    '..OOOOOOOOOOOO..',
    '.OLLLLLLLLLLLMO.',
    'OLWWLLLLLLLLMMDO',
    'OLWLFLLLLLLFMMDO',
    'OLLLFFFFFFFFMMDO',
    'OLLLFLLMMMMFMDDO',
    'OLLLFLMMMMMFMDDO',
    'OLLLFMMMMMMFMDDO',
    'OLLLFMMMMDDFMDDO',
    'OLLLFMMMDDDFMDDO',
    'OLLLFFFFFFFFMDDO',
    'OLMFMMMMMMMMFDDO',
    'OMMMMMMMMMMMDDDO',
    'ODDDDDDDDDDDDDDO',
    '.ODDDDDDDDDDDDO.',
    '..OOOOOOOOOOOO..',
  ],
  // 3 amethyst: octagon with a girdle line and a vertical crown facet
  [
    '....OOOOOOOO....',
    '..OOLLLLLLMMOO..',
    '.OLLWWLLLLLLMMO.',
    'OLLWLLLFFLLLMMDO',
    'OLLLLFLFFLMFMDDO',
    'OLLLFLLFFMMMFMDO',
    'OLLFLLLFFMMMMFDO',
    'OLFFFFFFFFFFFFDO',
    'OMFMMMMFFMMMMFDO',
    'OMMFMMMFFMMMFDDO',
    'OMMMFMMFFMMFDDDO',
    'OMMMMFMFFMFDDDDO',
    'OMMMMMFFFFDDDDDO',
    '.OMDDDDDDDDDDDO.',
    '..OODDDDDDDDOO..',
    '....OOOOOOOO....',
  ],
  // 4 emerald: tall rectangle with concentric step facets
  [
    '...OOOOOOOOOO...',
    '..OLLLLLLLLLMO..',
    '..OLWWLLLLLMDO..',
    '..OLFFFFFFFFDO..',
    '..OLFMMMMMMFDO..',
    '..OLFMFFFFMFDO..',
    '..OLFMFLMMDFDO..',
    '..OLFMFMMMDFDO..',
    '..OLFMFMMMDFDO..',
    '..OLFMFMMDDFDO..',
    '..OLFMFFFFMFDO..',
    '..OLFDDDDDDFDO..',
    '..OLFFFFFFFFDO..',
    '..OLDDDDDDDDDO..',
    '..ODDDDDDDDDDO..',
    '...OOOOOOOOOO...',
  ],
];

const GLYPH_TO_SLOT: Readonly<Record<string, number>> = { '.': 0, O: 1, M: 2, L: 3, D: 4, F: 5, W: 6 };

/** Wraps any finite number (including negatives) to a jewel colour index 0..4; non-finite values map to 0. */
export function normalizeColor(colorIndex: number): number {
  const n = Number.isFinite(colorIndex) ? Math.trunc(colorIndex) : 0;
  return ((n % JEWEL_COLORS) + JEWEL_COLORS) % JEWEL_COLORS;
}

/** The character grid (16 strings of 16 characters) for a jewel colour. */
export function jewelGrid(colorIndex: number): readonly string[] {
  return JEWEL_GRIDS[normalizeColor(colorIndex)]!;
}

/** Palette (7 CSS colours; slot 0 is transparent and empty) for a jewel colour. */
export function jewelPalette(colorIndex: number): readonly string[] {
  return JEWEL_PALETTES[normalizeColor(colorIndex)]!;
}

/** 16x16 palette indices (row-major, 256 entries) for a jewel colour. Pure and deterministic. */
export function jewelPixels(colorIndex: number): Uint8Array {
  const out = new Uint8Array(SPRITE_SIZE * SPRITE_SIZE);
  jewelGrid(colorIndex).forEach((row, y) => {
    for (let x = 0; x < SPRITE_SIZE; x++) out[y * SPRITE_SIZE + x] = GLYPH_TO_SLOT[row[x] ?? '.'] ?? 0;
  });
  return out;
}

/**
 * Garbage brick palette slots:
 * 0 transparent, 1 outline, 2 base, 3 base (mottled), 4 crack, 5 crack edge, 6 dark red speck, 7 bright red speck.
 */
export const GARBAGE_PALETTE: readonly string[] = ['', '#000000', '#1a100e', '#2b1b16', '#050202', '#5b4438', '#d0202a', '#ff4040'];

function hash32(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 16x16 palette indices for a cracked garbage brick. The pattern depends only on the board cell
 * (cellX, cellY), so a given cell always looks the same and nothing flickers between frames.
 */
export function garbagePixels(cellX: number, cellY: number): Uint8Array {
  const S = SPRITE_SIZE;
  const out = new Uint8Array(S * S);
  const prng = createRng(hash32(cellX, cellY, 0x6b0b));
  const rand = (): number => prng.next();
  const set = (x: number, y: number, v: number): void => { if (x > 0 && x < S - 1 && y > 0 && y < S - 1) out[y * S + x] = v; };
  const at = (x: number, y: number): number => out[y * S + x]!;

  // Body with a 1px outline and clipped corners.
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const corner = (x === 0 || x === S - 1) && (y === 0 || y === S - 1);
      if (corner) continue;
      const edge = x === 0 || y === 0 || x === S - 1 || y === S - 1;
      out[y * S + x] = edge ? 1 : (hash32(cellX * 31 + x, cellY * 17 + y, 7) % 5 === 0 ? 3 : 2);
    }
  }
  // Brick seams: one horizontal course and offset vertical joints.
  const seamY = 7 + (hash32(cellX, cellY, 1) % 2);
  for (let x = 1; x < S - 1; x++) set(x, seamY, 4);
  const jointTop = 4 + (hash32(cellX, cellY, 2) % 8);
  const jointBottom = 3 + (hash32(cellX, cellY, 3) % 9);
  for (let y = 1; y < seamY; y++) set(jointTop, y, 4);
  for (let y = seamY + 1; y < S - 1; y++) set(jointBottom, y, 4);

  // One jagged crack that wanders from the top edge to a random depth, with a lit edge on its right.
  let cx = 3 + Math.floor(rand() * (S - 6));
  const depth = 8 + Math.floor(rand() * 7);
  for (let y = 1; y <= depth; y++) {
    set(cx, y, 4);
    if (at(cx + 1, y) !== 4) set(cx + 1, y, 5);
    const step = rand();
    if (step < 0.3) { cx = Math.max(2, cx - 1); set(cx, y, 4); }
    else if (step > 0.7) { cx = Math.min(S - 3, cx + 1); set(cx, y, 4); }
  }
  // A short side crack from the left or right edge.
  const side = rand() < 0.5 ? 1 : S - 2;
  const sideY = 9 + Math.floor(rand() * 5);
  for (let i = 0, x = side, y = sideY; i < 5; i++) {
    set(x, y, 4);
    x += side === 1 ? 1 : -1;
    if (rand() < 0.5) y += rand() < 0.5 ? -1 : 1;
  }

  // Dark and bright red specks.
  const specks = 12 + Math.floor(rand() * 5);
  for (let i = 0; i < specks; i++) {
    const x = 1 + Math.floor(rand() * (S - 2));
    const y = 1 + Math.floor(rand() * (S - 2));
    set(x, y, rand() < 0.6 ? 6 : 7);
  }
  return out;
}

export interface JewelDrawOptions {
  /** Draw as a translucent landing preview. */
  ghost?: boolean;
  /** Draw as a white flash (outline kept, body white). */
  flash?: boolean;
  /** Extra opacity multiplier, 0..1. */
  alpha?: number;
}

const GHOST_ALPHA = 0.3;
const spriteCache = new Map<string, HTMLCanvasElement>();

/** Clears cached off-screen sprite canvases (useful for tests and context recovery). */
export function clearSpriteCache(): void {
  spriteCache.clear();
}

function paint(pixels: Uint8Array, palette: readonly string[], whiten: boolean): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const slot = pixels[y * SPRITE_SIZE + x]!;
      if (slot === 0) continue;
      ctx.fillStyle = whiten && slot !== 1 ? '#ffffff' : palette[slot]!;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function jewelSprite(colorIndex: number, flash: boolean): HTMLCanvasElement | null {
  const color = normalizeColor(colorIndex);
  const key = `j${color}${flash ? 'f' : ''}`;
  let sprite: HTMLCanvasElement | null | undefined = spriteCache.get(key);
  if (!sprite) {
    sprite = paint(jewelPixels(color), JEWEL_PALETTES[color]!, flash);
    if (sprite) spriteCache.set(key, sprite);
  }
  return sprite;
}

function blit(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, x: number, y: number, size: number, alpha: number): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha *= alpha;
  ctx.drawImage(sprite, 0, 0, SPRITE_SIZE, SPRITE_SIZE, x, y, size, size);
  ctx.restore();
}

/** Draws a jewel with its top-left corner at (x, y), scaled to `size` x `size` without smoothing. */
export function drawJewel(ctx: CanvasRenderingContext2D, colorIndex: number, x: number, y: number, size: number, opts: JewelDrawOptions = {}): void {
  const sprite = jewelSprite(colorIndex, opts.flash === true);
  if (sprite) blit(ctx, sprite, x, y, size, (opts.alpha ?? 1) * (opts.ghost ? GHOST_ALPHA : 1));
}

/** Draws the garbage brick for board cell (cellX, cellY) with its top-left corner at (x, y). */
export function drawGarbageBrick(ctx: CanvasRenderingContext2D, cellX: number, cellY: number, x: number, y: number, size: number, opts: JewelDrawOptions = {}): void {
  const flash = opts.flash === true;
  const key = `g${cellX},${cellY}${flash ? 'f' : ''}`;
  let sprite: HTMLCanvasElement | null | undefined = spriteCache.get(key);
  if (!sprite) {
    sprite = paint(garbagePixels(cellX, cellY), GARBAGE_PALETTE, flash);
    if (sprite) spriteCache.set(key, sprite);
  }
  if (sprite) blit(ctx, sprite, x, y, size, (opts.alpha ?? 1) * (opts.ghost ? GHOST_ALPHA : 1));
}
