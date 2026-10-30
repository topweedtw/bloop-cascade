import { applyGravity, clearGroups, createBoard, findGroups, isEmpty } from './board';
import { dropGarbage } from './garbage';
import { lockPair, movePair, rotatePair, spawnPair } from './pair';
import { createRng, type SeededRng } from './rng';
import { scoreStep } from './scoring';
import { SPAWN_X, SPAWN_Y, type Action, type GameState, type PairColors, type ResolveResult } from './types';
function draw(rng: SeededRng, colors: number): PairColors { return { pivot: rng.int(colors), child: rng.int(colors) }; }
export function createGame(options: { seed?: number; colors?: number } = {}): GameState {
  const colors = options.colors ?? 4;
  if (!Number.isInteger(colors) || colors < 3 || colors > 5) throw new RangeError('colors must be 3, 4 or 5');
  const rng = createRng(options.seed);
  return { board: createBoard(), currentPair: spawnPair(draw(rng, colors)), nextQueue: [draw(rng, colors), draw(rng, colors)], rng, colors, score: 0, chain: 0, maxChain: 0, phase: 'falling', pendingGarbage: 0 };
}
function spawnNext(state: GameState): GameState {
  if (!isEmpty(state.board, SPAWN_X, SPAWN_Y) || !isEmpty(state.board, SPAWN_X, 0)) return { ...state, currentPair: null, phase: 'gameover' };
  const rng = state.rng.clone();
  return { ...state, rng, currentPair: spawnPair(state.nextQueue[0]!), nextQueue: [state.nextQueue[1]!, draw(rng, state.colors)], phase: 'falling', chain: 0 };
}
export function queueGarbage(state: GameState, count: number): GameState {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a nonnegative integer');
  return { ...state, pendingGarbage: state.pendingGarbage + count };
}
export function act(state: GameState, action: Action): GameState {
  const pair = state.currentPair;
  if (state.phase !== 'falling' || !pair) return state;
  if (action === 'rotateCW' || action === 'rotateCCW') return { ...state, currentPair: rotatePair(state.board, pair, action === 'rotateCW' ? 1 : -1) };
  if (action === 'moveLeft' || action === 'moveRight') return { ...state, currentPair: movePair(state.board, pair, action === 'moveLeft' ? -1 : 1, 0) };
  let current = pair;
  let distance = 0;
  do {
    const next = movePair(state.board, current, 0, 1);
    if (next === current) break;
    current = next; distance++;
  } while (action === 'hardDrop');
  const score = state.score + (action === 'softDrop' ? distance : 0);
  if (action !== 'hardDrop' && distance > 0) return { ...state, currentPair: current, score };
  // A blocked soft drop, like a gravity tick, locks immediately.
  return { ...state, board: lockPair(state.board, current), currentPair: null, score, chain: 0, phase: 'resolving' };
}
export const moveLeft = (state: GameState): GameState => act(state, 'moveLeft');
export const moveRight = (state: GameState): GameState => act(state, 'moveRight');
export const rotateCW = (state: GameState): GameState => act(state, 'rotateCW');
export const rotateCCW = (state: GameState): GameState => act(state, 'rotateCCW');
export const softDrop = (state: GameState): GameState => act(state, 'softDrop');
export const hardDrop = (state: GameState): GameState => act(state, 'hardDrop');
export const tick = (state: GameState): GameState => act(state, 'tick');
/** One call pops exactly one wave and settles it. A subsequent empty call ends
 * resolution, drops up to 30 queued garbage, and spawns the next pair. */
export function stepResolve(state: GameState): ResolveResult {
  if (state.phase !== 'resolving') return { state, events: [] };
  const groups = findGroups(state.board);
  if (!groups.length) {
    if (state.pendingGarbage > 0) {
      const rng = state.rng.clone();
      const count = Math.min(30, state.pendingGarbage);
      state = { ...state, rng, board: dropGarbage(state.board, count, rng), pendingGarbage: state.pendingGarbage - count };
    }
    return { state: spawnNext(state), events: [] };
  }
  const chain = state.chain + 1;
  const scoreGained = scoreStep(groups, chain);
  const popped = groups.flatMap(group => group.cells.map(p => ({ ...p, color: group.color })));
  return {
    state: { ...state, board: applyGravity(clearGroups(state.board, groups)), chain, maxChain: Math.max(state.maxChain, chain), score: state.score + scoreGained },
    events: [{ popped, chain, scoreGained, groups, colors: new Set(groups.map(g => g.color)).size }],
  };
}
