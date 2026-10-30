import { HEIGHT, VISIBLE_ROWS, WIDTH, type Board } from '../core';

export interface WorldPoint { x: number; y: number }

/** Board cell -> world position (1 unit per cell, board centred on the origin, +y up). Row 0 is hidden. */
export function cellToWorld(x: number, y: number, out: WorldPoint = { x: 0, y: 0 }): WorldPoint {
  out.x = x + 0.5 - WIDTH / 2;
  out.y = VISIBLE_ROWS / 2 - (y - 0.5);
  return out;
}

export function cellIndex(x: number, y: number): number {
  return y * WIDTH + x;
}

/**
 * Calls `visit` for every right/down pair of same-colour orthogonal neighbours on visible rows.
 * `skip` is an optional mask (indexed by cellIndex) of cells that must not be connected.
 */
export function forEachBridge(
  board: Board,
  skip: ArrayLike<number> | null,
  visit: (x: number, y: number, dx: number, dy: number, color: number) => void,
): void {
  for (let y = 1; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const value = board[y]?.[x];
      if (typeof value !== 'number' || (skip && skip[cellIndex(x, y)])) continue;
      if (board[y]?.[x + 1] === value && !(skip && skip[cellIndex(x + 1, y)])) visit(x, y, 1, 0, value);
      if (y + 1 < HEIGHT && board[y + 1]?.[x] === value && !(skip && skip[cellIndex(x, y + 1)])) visit(x, y, 0, 1, value);
    }
  }
}
