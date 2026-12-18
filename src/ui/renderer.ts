import { HEIGHT, WIDTH, VISIBLE_ROWS, movePair, pairCells, type Board, type GameState, type PairColors } from '../core';
import { POP_DURATION_MS, type BoardRenderer, type PopAnimation } from './renderer-types';
import { drawGarbageBrick, drawJewel } from './jewel-sprites';

/** Share of a cell (or preview pitch) that a jewel fills. */
const JEWEL_FILL = 0.92;
/** Fraction of the pop animation spent flashing white before the jewel shrinks. */
const FLASH_PORTION = 0.35;
const STAR_COLORS = ['#ffd23a', '#ff9a1f', '#fff1a0', '#ff7a14'] as const;
const STARS_PER_JEWEL = 6;
const BOARD_BG = '#000000';
const GRID_COLOR = '#2a2a2a';
const FONT_STACK = '"Press Start 2P", "Bloop Sans TC", ui-monospace, "Courier New", monospace';

export type { PopAnimation };

/** Replaces a canvas with an uninitialized clone so 2D fallback can acquire a context after WebGL init or loss. */
export function replaceCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
  canvas.replaceWith(replacement);
  return replacement;
}

export interface PopFrame {
  /** Jewel size multiplier (1 = full size). */
  scale: number;
  /** Draw the jewel as a white flash. */
  flash: boolean;
  /** Jewel opacity. */
  alpha: number;
  /** Draw the flying star particles. */
  stars: boolean;
  /** Chain text rise as a fraction of the full rise (0 = stays in place). */
  rise: number;
}

/**
 * Pure description of one pop-animation frame. With reduced motion there is no flash, shrink,
 * particles or text movement; the jewel only fades out.
 */
export function popFrame(progress: number, reducedMotion: boolean): PopFrame {
  const p = Math.min(1, Math.max(0, progress));
  if (reducedMotion) return { scale: 1, flash: false, alpha: 1 - p, stars: false, rise: 0 };
  return {
    scale: p < FLASH_PORTION ? 1 : 1 - (p - FLASH_PORTION) / (1 - FLASH_PORTION),
    flash: p < FLASH_PORTION + 0.15,
    alpha: 1,
    stars: true,
    rise: p,
  };
}

/** Small deterministic hash so star scatter is stable for a given cell and star index. */
function starSeed(x: number, y: number, i: number): number {
  let h = (Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * 2D pixel-art renderer. All drawing happens in device pixels (identity transform) with integer
 * coordinates so sprites scale without smoothing artefacts.
 */
export class CanvasRenderer implements BoardRenderer {
  readonly cellUnits = WIDTH;
  private readonly context: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  /** Cell pitch in device pixels (integer). */
  private cell = 1;
  private offsetX = 0;
  private offsetY = 0;
  private dpr = 1;
  private readonly popped = new Uint8Array(WIDTH * HEIGHT);
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;
  private readonly onReducedMotionChange = (event: MediaQueryListEvent): void => { this.reducedMotion = event.matches; };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    this.context = context;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mql.matches;
      mql.addEventListener('change', this.onReducedMotionChange);
      this.reducedMotionQuery = mql;
    }
  }

  get element(): HTMLCanvasElement { return this.canvas; }

  dispose(): void {
    this.reducedMotionQuery?.removeEventListener('change', this.onReducedMotionChange);
    this.reducedMotionQuery = null;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(rect.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * this.dpr));
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.width = this.canvas.width;
    this.height = this.canvas.height;
    this.cell = Math.max(1, Math.floor(Math.min(this.width / WIDTH, this.height / VISIBLE_ROWS)));
    this.offsetX = Math.floor((this.width - WIDTH * this.cell) / 2);
    this.offsetY = Math.floor((this.height - VISIBLE_ROWS * this.cell) / 2);
  }

  draw(state: GameState, animation: PopAnimation | null, now: number): void {
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);
    this.drawBoard();
    const board = animation ? animation.board : state.board;
    this.popped.fill(0);
    if (animation) {
      for (const cell of animation.cells) {
        if (cell.x >= 0 && cell.x < WIDTH && cell.y >= 0 && cell.y < HEIGHT) {
          this.popped[cell.y * WIDTH + cell.x] = 1;
        }
      }
    }
    for (let y = 1; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const cell = board[y]![x];
        if (cell !== null && cell !== undefined && this.popped[y * WIDTH + x] === 0) this.drawCell(x, y, cell);
      }
    }
    if (state.phase === 'falling' && state.currentPair) {
      this.drawGhost(state);
      const [pivot, child] = pairCells(state.currentPair);
      this.drawCell(pivot.x, pivot.y, state.currentPair.colors.pivot);
      this.drawCell(child.x, child.y, state.currentPair.colors.child);
    }
    if (animation) this.drawPopAnimation(animation, now);
  }

  /**
   * Classic NEXT column: the next pair large (~0.95x board cell), the next-next pair
   * smaller (~0.7x) and offset diagonally down/right. Panel unit u ≈ one board cell
   * (canvas is 1.75u wide x 2.5u tall, sized by CSS from the board width).
   */
  drawNextPanel(canvas: HTMLCanvasElement, nextPair: PairColors | undefined, nextNextPair: PairColors | undefined): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BOARD_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const u = Math.min(canvas.width / 1.75, canvas.height / 2.5);
    if (nextPair) this.drawPreviewPair(ctx, 0.555 * u, 0.55 * u, 0.95 * u, nextPair);
    if (nextNextPair) this.drawPreviewPair(ctx, 1.33 * u, 1.4 * u, 0.7 * u, nextNextPair);
  }

  /** Vertical pair as it spawns: child on top, pivot below; (x, topY) is the child's centre and `size` the cell pitch. */
  private drawPreviewPair(ctx: CanvasRenderingContext2D, x: number, topY: number, size: number, pair: PairColors): void {
    const jewel = Math.max(1, Math.round(size * JEWEL_FILL));
    for (const [color, cy] of [[pair.child, topY], [pair.pivot, topY + size]] as const) {
      drawJewel(ctx, color, Math.round(x - jewel / 2), Math.round(cy - jewel / 2), jewel);
    }
  }

  private drawBoard(): void {
    const ctx = this.context;
    const w = WIDTH * this.cell;
    const h = VISIBLE_ROWS * this.cell;
    const line = Math.max(1, Math.round(this.dpr));
    ctx.fillStyle = BOARD_BG;
    ctx.fillRect(this.offsetX, this.offsetY, w, h);
    ctx.fillStyle = GRID_COLOR;
    for (let x = 0; x <= WIDTH; x++) {
      const px = Math.min(this.offsetX + x * this.cell, this.offsetX + w - line);
      ctx.fillRect(px, this.offsetY, line, h);
    }
    for (let y = 0; y <= VISIBLE_ROWS; y++) {
      const py = Math.min(this.offsetY + y * this.cell, this.offsetY + h - line);
      ctx.fillRect(this.offsetX, py, w, line);
    }
  }

  private drawGhost(state: GameState): void {
    let ghost = state.currentPair!;
    while (true) {
      const next = movePair(state.board, ghost, 0, 1);
      if (next === ghost) break;
      ghost = next;
    }
    const [pivot, child] = pairCells(ghost);
    this.drawCell(pivot.x, pivot.y, ghost.colors.pivot, true);
    this.drawCell(child.x, child.y, ghost.colors.child, true);
  }

  private drawPopAnimation(animation: PopAnimation, now: number): void {
    const ctx = this.context;
    const progress = Math.min(1, Math.max(0, (now - animation.startedAt) / POP_DURATION_MS));
    const full = this.jewelSize();
    const frame = popFrame(progress, this.reducedMotion);
    const size = Math.round(full * frame.scale);
    for (const cell of animation.cells) {
      if (cell.y < 1 || cell.y > VISIBLE_ROWS) continue;
      const cx = this.offsetX + Math.round((cell.x + 0.5) * this.cell);
      const cy = this.offsetY + Math.round((cell.y - 0.5) * this.cell);
      if (size >= 2) drawJewel(ctx, cell.color, cx - Math.floor(size / 2), cy - Math.floor(size / 2), size, { flash: frame.flash, alpha: frame.alpha });
      if (frame.stars) this.drawStars(cell.x, cell.y, cx, cy, progress);
    }
    if (animation.chain >= 2 || animation.scoreGained > 0) this.drawChainText(animation, progress, frame.rise);
  }

  /** A few gold/orange square pixels flying out of a popped jewel. */
  private drawStars(cellX: number, cellY: number, cx: number, cy: number, progress: number): void {
    const start = 0.2;
    if (progress <= start) return;
    const ctx = this.context;
    const t = (progress - start) / (1 - start);
    const px = Math.max(1, Math.round(this.cell / 8));
    ctx.save();
    ctx.globalAlpha = 1 - t * t;
    for (let i = 0; i < STARS_PER_JEWEL; i++) {
      const seed = starSeed(cellX, cellY, i);
      const angle = ((seed & 0xffff) / 0x10000) * Math.PI * 2;
      const speed = 0.45 + (((seed >>> 16) & 0xff) / 255) * 0.55;
      const dist = this.cell * 0.9 * speed * t;
      const sx = Math.round(cx + Math.cos(angle) * dist - px / 2);
      const sy = Math.round(cy + Math.sin(angle) * dist - px / 2);
      ctx.fillStyle = STAR_COLORS[seed % STAR_COLORS.length]!;
      ctx.fillRect(sx, sy, px, px);
    }
    ctx.restore();
  }

  private drawChainText(animation: PopAnimation, progress: number, riseFraction: number): void {
    const ctx = this.context;
    const rise = Math.round(riseFraction * this.cell * 0.75);
    const text = animation.chain >= 2 ? `${animation.chain} 連鎖! +${animation.scoreGained}` : `+${animation.scoreGained}`;
    let fontSize = Math.max(10, Math.round(this.cell * 0.4));
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
    const maxWidth = WIDTH * this.cell * 0.96;
    const measured = ctx.measureText(text).width;
    if (measured > maxWidth) {
      fontSize = Math.max(8, Math.floor(fontSize * maxWidth / measured));
      ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
    }
    const x = Math.round(this.offsetX + (WIDTH * this.cell) / 2);
    const y = Math.round(this.offsetY + this.cell * 4.5 - rise);
    const d = Math.max(1, Math.round(fontSize / 8));
    ctx.fillStyle = '#2a0e00';
    for (const [ox, oy] of [[-d, 0], [d, 0], [0, -d], [0, d], [d, d]] as const) ctx.fillText(text, x + ox, y + oy);
    ctx.fillStyle = '#d9620b';
    ctx.fillText(text, x, y + d);
    ctx.fillStyle = animation.chain >= 3 ? '#ffe04a' : '#ffb02e';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  private jewelSize(): number { return Math.max(1, Math.round(this.cell * JEWEL_FILL)); }

  private drawCell(x: number, y: number, value: number | 'garbage', ghost = false): void {
    if (y < 1 || y > VISIBLE_ROWS) return;
    const size = this.jewelSize();
    const inset = Math.floor((this.cell - size) / 2);
    const px = this.offsetX + x * this.cell + inset;
    const py = this.offsetY + (y - 1) * this.cell + inset;
    if (value === 'garbage') drawGarbageBrick(this.context, x, y, px, py, size, { ghost });
    else drawJewel(this.context, value, px, py, size, { ghost });
  }
}

/**
 * Original 3D-line appearance fallback: soft blob pieces on a pastel board.
 * Used for the CPU board and when WebGL is unavailable in the default (3d) theme;
 * the jewel theme uses CanvasRenderer above. Ported verbatim from line/3d.
 */
const BLOB_COLORS = [
  ['#ff2d55', '#d91e48'],
  ['#0a84ff', '#0064d9'],
  ['#ffd60a', '#e5b800'],
  ['#bf5af2', '#9e36d5'],
  ['#30d158', '#18aa40'],
] as const;

export class BlobCanvasRenderer implements BoardRenderer {
  readonly cellUnits = WIDTH;
  private readonly context: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private cell = 1;
  private offsetX = 0;
  private offsetY = 0;
  /** Reused per-frame mask of cells being popped (index y * WIDTH + x); avoids per-frame allocation. */
  private readonly popped = new Uint8Array(WIDTH * HEIGHT);

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable.');
    this.context = context;
  }

  get element(): HTMLCanvasElement { return this.canvas; }

  dispose(): void {}

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = rect.width;
    this.height = rect.height;
    this.cell = Math.min(this.width / WIDTH, this.height / VISIBLE_ROWS);
    this.offsetX = (this.width - WIDTH * this.cell) / 2;
    this.offsetY = (this.height - VISIBLE_ROWS * this.cell) / 2;
  }

  draw(state: GameState, animation: PopAnimation | null, now: number): void {
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);
    this.drawBoard();
    const board = animation ? animation.board : state.board;
    this.popped.fill(0);
    if (animation) {
      for (const cell of animation.cells) {
        if (cell.x >= 0 && cell.x < WIDTH && cell.y >= 0 && cell.y < HEIGHT) this.popped[cell.y * WIDTH + cell.x] = 1;
      }
    }
    this.drawConnections(board);
    for (let y = 1; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const cell = board[y]![x];
        if (cell !== null && cell !== undefined && this.popped[y * WIDTH + x] === 0) this.drawCell(x, y, cell);
      }
    }
    if (state.phase === 'falling' && state.currentPair) {
      this.drawGhost(state);
      const [pivot, child] = pairCells(state.currentPair);
      this.drawCell(pivot.x, pivot.y, state.currentPair.colors.pivot);
      this.drawCell(child.x, child.y, state.currentPair.colors.child);
    }
    if (animation) this.drawPopAnimation(animation, now);
  }

  /**
   * Classic NEXT column: the next pair large (~0.95x board cell), the next-next pair
   * smaller (~0.7x) and offset diagonally down/right. Panel unit u ≈ one board cell
   * (canvas is 1.75u wide x 2.5u tall, sized by CSS from the board width).
   */
  drawNextPanel(canvas: HTMLCanvasElement, nextPair: PairColors | undefined, nextNextPair: PairColors | undefined): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const u = Math.min(rect.width / 1.75, rect.height / 2.5);
    if (nextPair) this.drawPreviewPair(ctx, 0.555 * u, 0.55 * u, 0.95 * u, nextPair);
    if (nextNextPair) this.drawPreviewPair(ctx, 1.33 * u, 1.4 * u, 0.7 * u, nextNextPair);
  }

  /** Vertical pair as it spawns: child on top, pivot below; `size` is the cell pitch. */
  private drawPreviewPair(ctx: CanvasRenderingContext2D, x: number, topY: number, size: number, pair: PairColors): void {
    if (pair.child === pair.pivot) {
      const palette = BLOB_COLORS[pair.pivot % BLOB_COLORS.length]!;
      ctx.save();
      ctx.strokeStyle = palette[1];
      ctx.lineWidth = size * 0.55;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x, topY + size); ctx.stroke();
      ctx.restore();
    }
    this.drawBlob(ctx, x, topY, size * 0.43, pair.child);
    this.drawBlob(ctx, x, topY + size, size * 0.43, pair.pivot);
  }

  private drawBoard(): void {
    const ctx = this.context;
    const radius = this.cell * 0.18;
    ctx.fillStyle = '#e5ddf5';
    this.roundRect(ctx, this.offsetX - 3, this.offsetY - 3, WIDTH * this.cell + 6, VISIBLE_ROWS * this.cell + 6, radius);
    ctx.fill();
    ctx.strokeStyle = '#ff78b2';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(108,78,156,.12)';
    ctx.lineWidth = 1;
    for (let x = 1; x < WIDTH; x++) {
      const px = this.offsetX + x * this.cell;
      ctx.beginPath(); ctx.moveTo(px, this.offsetY); ctx.lineTo(px, this.offsetY + VISIBLE_ROWS * this.cell); ctx.stroke();
    }
    for (let y = 1; y < VISIBLE_ROWS; y++) {
      const py = this.offsetY + y * this.cell;
      ctx.beginPath(); ctx.moveTo(this.offsetX, py); ctx.lineTo(this.offsetX + WIDTH * this.cell, py); ctx.stroke();
    }
  }

  private drawConnections(board: Board): void {
    const ctx = this.context;
    for (let y = 1; y <= VISIBLE_ROWS; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const value = board[y]![x];
        if (typeof value !== 'number' || this.popped[y * WIDTH + x] === 1) continue;
        for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
          if (board[y + dy]?.[x + dx] !== value || this.popped[(y + dy) * WIDTH + x + dx] === 1) continue;
          const a = this.center(x, y);
          const b = this.center(x + dx, y + dy);
          const palette = BLOB_COLORS[value % BLOB_COLORS.length]!;
          ctx.save();
          ctx.strokeStyle = palette[1];
          ctx.lineWidth = this.cell * 0.55;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  private drawGhost(state: GameState): void {
    let ghost = state.currentPair!;
    while (true) {
      const next = movePair(state.board, ghost, 0, 1);
      if (next === ghost) break;
      ghost = next;
    }
    const [pivot, child] = pairCells(ghost);
    this.context.save();
    this.context.globalAlpha = 0.22;
    this.drawCell(pivot.x, pivot.y, ghost.colors.pivot);
    this.drawCell(child.x, child.y, ghost.colors.child);
    this.context.restore();
  }

  private drawPopAnimation(animation: PopAnimation, now: number): void {
    const progress = Math.min(1, (now - animation.startedAt) / POP_DURATION_MS);
    const scale = 1 + progress * 0.8;
    for (const cell of animation.cells) {
      this.context.save();
      this.context.globalAlpha = 1 - progress;
      const { x, y } = this.center(cell.x, cell.y);
      this.context.translate(x, y);
      this.context.scale(scale, scale);
      this.drawBlob(this.context, 0, 0, this.cell * 0.43, cell.color, progress < 0.35);
      this.context.restore();
    }
    if (animation.chain >= 2 || animation.scoreGained > 0) {
      const rise = progress * this.cell * 0.75;
      this.context.save();
      this.context.globalAlpha = 1 - progress;
      this.context.textAlign = 'center';
      this.context.font = `900 ${Math.max(18, this.cell * 0.58)}px system-ui, sans-serif`;
      this.context.fillStyle = '#fff4a8';
      this.context.shadowColor = '#7b3ff2';
      this.context.shadowBlur = 9;
      const text = animation.chain >= 2 ? `${animation.chain} 連鎖! +${animation.scoreGained}` : `+${animation.scoreGained}`;
      this.context.fillText(text, this.width / 2, this.offsetY + this.cell * 4.5 - rise);
      this.context.restore();
    }
  }

  private drawCell(x: number, y: number, value: number | 'garbage'): void {
    if (y < 1 || y > VISIBLE_ROWS) return;
    const center = this.center(x, y);
    if (value === 'garbage') {
      this.context.save();
      this.context.globalAlpha = 0.7;
      this.context.fillStyle = '#aeb8d2';
      this.context.beginPath();
      this.context.arc(center.x, center.y, this.cell * 0.38, 0, Math.PI * 2);
      this.context.fill();
      this.context.strokeStyle = '#e7edff';
      this.context.lineWidth = 1.5;
      this.context.stroke();
      this.context.restore();
      return;
    }
    this.drawBlob(this.context, center.x, center.y, this.cell * 0.43, value);
  }

  private drawBlob(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: number, flash = false): void {
    const palette = BLOB_COLORS[color % BLOB_COLORS.length]!;
    const gradient = ctx.createRadialGradient(x - radius * 0.38, y - radius * 0.45, radius * 0.08, x, y, radius * 1.15);
    gradient.addColorStop(0, flash ? '#ffffff' : palette[0]);
    gradient.addColorStop(0.62, palette[0]);
    gradient.addColorStop(1, palette[1]);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 0.92, radius, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.38)';
    ctx.lineWidth = Math.max(1, radius * 0.08);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.beginPath();
    ctx.ellipse(x - radius * 0.34, y - radius * 0.38, radius * 0.2, radius * 0.13, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#19214a';
    for (const eye of [-0.23, 0.23]) {
      ctx.beginPath();
      ctx.ellipse(x + radius * eye, y + radius * 0.08, radius * 0.1, radius * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private center(x: number, y: number): { x: number; y: number } {
    return { x: this.offsetX + (x + 0.5) * this.cell, y: this.offsetY + (y - 0.5) * this.cell };
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }
}
