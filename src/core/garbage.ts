import { cloneBoard } from './board';
import type { SeededRng } from './rng';
import { HEIGHT, WIDTH, type Board } from './types';
export function computeGarbage(score: number, targetPoint = 70): { count: number; leftover: number } {
  if (!Number.isFinite(score) || score < 0 || !Number.isFinite(targetPoint) || targetPoint <= 0) throw new RangeError('score must be nonnegative and targetPoint positive');
  const count = Math.floor(score / targetPoint);
  return { count, leftover: score - count * targetPoint };
}
/** Cancels outgoing garbage against incoming garbage. Surplus outgoing is sent; surplus incoming remains. */
export function offsetGarbage(outgoing: number, incoming: number): { sent: number; remainingIncoming: number } {
  if (!Number.isInteger(outgoing) || outgoing < 0 || !Number.isInteger(incoming) || incoming < 0) throw new RangeError('outgoing and incoming must be nonnegative integers');
  return outgoing >= incoming ? { sent: outgoing - incoming, remainingIncoming: 0 } : { sent: 0, remainingIncoming: incoming - outgoing };
}
/** Returns a new board, consuming rng. Each batch sends one cell per column;
 * a shuffled column order chooses partial rows. Cells enter from above and fall
 * to the first obstruction; full columns are skipped. At most 30 are placed.
 */
export function dropGarbage(board: Board, count: number, rng: SeededRng): Board {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a nonnegative integer');
  const result = cloneBoard(board);
  let remaining = Math.min(30, count);
  while (remaining > 0) {
    const columns = Array.from({ length: WIDTH }, (_, x) => x).filter(x => result[0]![x] === null);
    if (!columns.length) break;
    for (let i = columns.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      [columns[i], columns[j]] = [columns[j]!, columns[i]!];
    }
    for (const x of columns) {
      if (remaining === 0) break;
      let y = 0;
      while (y + 1 < HEIGHT && result[y + 1]![x] === null) y++;
      result[y]![x] = 'garbage'; remaining--;
    }
  }
  return result;
}
