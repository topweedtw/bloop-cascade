import { applyGravity, cloneBoard, isEmpty } from './board';
import { SPAWN_X, SPAWN_Y, type Board, type Orientation, type Pair, type PairColors, type Position } from './types';
const orientations: Orientation[] = ['up', 'right', 'down', 'left'];
const offsets: Record<Orientation, Position> = { up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
export function spawnPair(colors: PairColors): Pair { return { x: SPAWN_X, y: SPAWN_Y, colors: { ...colors }, orientation: 'up', quickTurn: false }; }
export function pairCells(pair: Pair): [Position, Position] {
  const offset = offsets[pair.orientation];
  return [{ x: pair.x, y: pair.y }, { x: pair.x + offset.x, y: pair.y + offset.y }];
}
export function canPlace(board: Board, pair: Pair): boolean { return pairCells(pair).every(p => isEmpty(board, p.x, p.y)); }
export function movePair(board: Board, pair: Pair, dx: number, dy: number): Pair {
  const moved = { ...pair, x: pair.x + dx, y: pair.y + dy };
  return canPlace(board, moved) ? moved : pair;
}
export function rotatePair(board: Board, pair: Pair, direction: 1 | -1): Pair {
  const index = orientations.indexOf(pair.orientation);
  const orientation = orientations[(index + direction + 4) % 4]!;
  const rotated = { ...pair, orientation, quickTurn: false };
  if (canPlace(board, rotated)) return rotated;
  const offset = offsets[orientation];
  if (offset.x !== 0) {
    const kicked = { ...rotated, x: pair.x - offset.x };
    if (canPlace(board, kicked)) return kicked;
  } else if (orientation === 'down') {
    const kicked = { ...rotated, y: pair.y - 1 };
    if (canPlace(board, kicked)) return kicked;
  }
  if (pair.orientation === 'up' || pair.orientation === 'down') {
    if (pair.quickTurn) {
      // Exchange pivot/child positions, so a narrow shaft needs no extra space.
      const child = pairCells(pair)[1];
      const flipped: Pair = { ...pair, x: child.x, y: child.y, orientation: pair.orientation === 'up' ? 'down' : 'up', quickTurn: false };
      if (canPlace(board, flipped)) return flipped;
    }
    return { ...pair, quickTurn: true };
  }
  return pair;
}
/** Place both blobs, then settle each column, including preexisting floating cells. */
export function lockPair(board: Board, pair: Pair): Board {
  const result = cloneBoard(board);
  const [pivot, child] = pairCells(pair);
  result[pivot.y]![pivot.x] = pair.colors.pivot;
  result[child.y]![child.x] = pair.colors.child;
  return applyGravity(result);
}
