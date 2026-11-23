import { act, hardDrop, stepResolve } from './engine';
import { HEIGHT, SPAWN_X, WIDTH, type Action, type Board, type GameState, type Orientation, type Pair } from './types';
/**
 * Greedy CPU opponent. It looks only at the current pair (no previews, no RNG use):
 *  1. Breadth-first search over moveLeft/moveRight/rotateCW/rotateCCW, applied with the real
 *     engine `act`, finds every placement (x, y, orientation) that is reachable, including wall
 *     kicks and quick turns. The first, hence shortest, action path to each placement is kept.
 *  2. Each placement is locked with hardDrop and its chain is resolved on a copy of the state.
 *  3. The resulting board is scored by `evaluate` (see below); the best placement wins.
 *     Ties go to the lower pair x, then orientation order up, right, down, left.
 * The plan always ends with hardDrop, so the CPU never waits for the lock delay.
 */
const moves: Action[] = ['moveLeft', 'moveRight', 'rotateCW', 'rotateCCW'];
const orientationRank: Record<Orientation, number> = { up: 0, right: 1, down: 2, left: 3 };
const key = (p: Pair): string => `${p.x},${p.y},${p.orientation},${p.quickTurn}`;
interface Placement { pair: Pair; path: Action[] }
function reachablePlacements(state: GameState): Placement[] {
  const start = state.currentPair!;
  const seen = new Set([key(start)]);
  const places = new Map<string, Placement>();
  let queue: { game: GameState; path: Action[] }[] = [{ game: state, path: [] }];
  while (queue.length) {
    const nextQueue: typeof queue = [];
    for (const { game, path } of queue) {
      const pair = game.currentPair!;
      const place = `${pair.x},${pair.y},${pair.orientation}`;
      if (!places.has(place)) places.set(place, { pair, path });
      for (const action of moves) {
        const moved = act(game, action);
        const movedPair = moved.currentPair!;
        if (seen.has(key(movedPair))) continue;
        seen.add(key(movedPair));
        nextQueue.push({ game: moved, path: [...path, action] });
      }
    }
    queue = nextQueue;
  }
  return [...places.values()];
}
const heightOf = (board: Board, x: number): number => { let y = 0; while (y < HEIGHT && board[y]![x] === null) y++; return HEIGHT - y; };
/**
 * Higher is better. Terms:
 *  - pops: the chain's score, plus 200 per chain step;
 *  - same-colour adjacency: +8 per horizontally or vertically adjacent same-colour pair,
 *    and +12 per group of exactly three (one blob short of popping);
 *  - isolation: -3 per coloured blob with no same-colour neighbour;
 *  - height: -2 per cell of the tallest column and -6 per cell in the spawn column (x = 2);
 *  - game over (spawn cells blocked): -1,000,000.
 */
function evaluate(board: Board, chainSteps: number, chainScore: number): number {
  let value = chainScore + 200 * chainSteps;
  for (let y = 1; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const color = board[y]![x];
    if (typeof color !== 'number') continue;
    const right = x + 1 < WIDTH && board[y]![x + 1] === color;
    const below = y + 1 < HEIGHT && board[y + 1]![x] === color;
    const left = x > 0 && board[y]![x - 1] === color;
    const above = y > 1 && board[y - 1]![x] === color;
    if (right) value += 8;
    if (below) value += 8;
    if (!right && !below && !left && !above) value -= 3;
  }
  value += 12 * threeGroups(board);
  let tallest = 0;
  for (let x = 0; x < WIDTH; x++) tallest = Math.max(tallest, heightOf(board, x));
  value -= 2 * tallest + 6 * heightOf(board, SPAWN_X);
  if (board[1]![SPAWN_X] !== null || board[0]![SPAWN_X] !== null) value -= 1_000_000;
  return value;
}
/** findGroups only reports groups of 4+, so groups of exactly three are counted here. */
function threeGroups(board: Board): number {
  const seen = new Set<string>();
  let count = 0;
  for (let y = 1; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const color = board[y]![x];
    if (typeof color !== 'number' || seen.has(`${x},${y}`)) continue;
    const cells = [[x, y]] as [number, number][];
    seen.add(`${x},${y}`);
    for (let i = 0; i < cells.length; i++) {
      const [cx, cy] = cells[i]!;
      for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]] as [number, number][]) {
        if (nx < 0 || nx >= WIDTH || ny < 1 || ny >= HEIGHT || seen.has(`${nx},${ny}`) || board[ny]![nx] !== color) continue;
        seen.add(`${nx},${ny}`); cells.push([nx, ny]);
      }
    }
    if (cells.length === 3) count++;
  }
  return count;
}
function simulate(state: GameState, pair: Pair): number {
  let game = hardDrop({ ...state, currentPair: pair, rng: state.rng.clone() });
  let steps = 0;
  let score = 0;
  for (;;) {
    const result = stepResolve(game);
    const event = result.events[0];
    if (!event) {
      // Empty resolve applies leftover conversion, offset, incoming drop, and spawn or game over.
      return evaluate(result.state.board, steps, score);
    }
    steps++; score += event.scoreGained;
    game = result.state;
  }
}
/** Deterministic action list that places the current pair and ends with hardDrop; [] if there is nothing to place. */
export function planCpuMove(state: GameState): Action[] {
  if (state.phase !== 'falling' || !state.currentPair) return [];
  let best: { value: number; place: Placement } | null = null;
  const places = reachablePlacements(state).sort((a, b) => a.pair.x - b.pair.x || orientationRank[a.pair.orientation] - orientationRank[b.pair.orientation]);
  for (const place of places) {
    const value = simulate(state, place.pair);
    if (!best || value > best.value) best = { value, place };
  }
  return best ? [...best.place.path, 'hardDrop'] : [];
}
/** The next action of `plan` (planned from `state` when omitted), or null when there is none. */
export function nextCpuAction(state: GameState, plan?: Action[]): Action | null {
  return (plan ?? planCpuMove(state))[0] ?? null;
}
