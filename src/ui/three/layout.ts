import { HEIGHT, VISIBLE_ROWS, WIDTH, type Board, type Pair } from '../../core';
export const FRAME_MARGIN = 0.42;
export const BOARD_WIDTH = WIDTH + 2 * FRAME_MARGIN;
export const TILT = 7 * Math.PI / 180;
export function worldX(x: number): number { return x - 2.5; }
export function worldY(y: number): number { return 6.5 - y; }
export function cameraDistance(width: number, height: number, aspect: number, fov = 22): number {
  return Math.max(height, width / aspect) / (2 * Math.tan(fov * Math.PI / 360));
}
export function childDX(pair: Pair): number { return pair.orientation === 'right' ? 1 : pair.orientation === 'left' ? -1 : 0; }
export function childDY(pair: Pair): number { return pair.orientation === 'down' ? 1 : pair.orientation === 'up' ? -1 : 0; }
/** Returns a vertical offset; neither the board nor pair is mutated. */
export function ghostDrop(board: Board, pair: Pair): number {
  const cx = pair.x + childDX(pair), cy = pair.y + childDY(pair);
  let drop = 0;
  while (pair.y + drop + 1 < HEIGHT && cy + drop + 1 < HEIGHT) {
    const py = pair.y + drop + 1, ny = cy + drop + 1;
    if (pair.x < 0 || pair.x >= WIDTH || cx < 0 || cx >= WIDTH) break;
    if ((py >= 0 && board[py]![pair.x] !== null) || (ny >= 0 && board[ny]![cx] !== null)) break;
    drop++;
  }
  return drop;
}
/** Packed x, y, color, axis (0 horizontal, 1 vertical). Capacity: 131 * 4. */
export function enumerateBridges(board: Board, out: Float32Array): number {
  let count = 0;
  for (let y = 1; y <= VISIBLE_ROWS; y++) for (let x = 0; x < WIDTH; x++) {
    const color = board[y]![x];
    if (typeof color !== 'number') continue;
    for (let axis = 0; axis < 2; axis++) {
      if ((axis === 0 && x === WIDTH - 1) || (axis === 1 && y === VISIBLE_ROWS)) continue;
      if (board[y + axis]![x + 1 - axis] !== color) continue;
      const i = count++ * 4;
      out[i] = x; out[i + 1] = y; out[i + 2] = color; out[i + 3] = axis;
    }
  }
  return count;
}
