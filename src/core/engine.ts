import { applyGravity, clearGroups, createBoard, findGroups, isEmpty } from './board';
import { computeGarbage, dropGarbage, offsetGarbage } from './garbage';
import { lockPair, movePair, rotatePair, spawnPair } from './pair';
import { createRng, type SeededRng } from './rng';
import { scoreStep } from './scoring';
import { SPAWN_X, SPAWN_Y, type Action, type GameState, type Pair, type PairColors, type ResolveResult } from './types';
export const DEFAULT_LOCK_DELAY_TICKS = 15;
/** Moves/rotations that may refill the lock delay while the pair stays grounded. */
export const MAX_LOCK_RESETS = 8;
function draw(rng: SeededRng, colors: number): PairColors { return { pivot: rng.int(colors), child: rng.int(colors) }; }
export function createGame(options: { seed?: number; colors?: number; lockDelayTicks?: number } = {}): GameState {
  const colors = options.colors ?? 4;
  if (!Number.isInteger(colors) || colors < 3 || colors > 5) throw new RangeError('colors must be 3, 4 or 5');
  const lockDelayTicks = options.lockDelayTicks ?? DEFAULT_LOCK_DELAY_TICKS;
  if (!Number.isInteger(lockDelayTicks) || lockDelayTicks < 0) throw new RangeError('lockDelayTicks must be a nonnegative integer');
  const rng = createRng(options.seed);
  return {
    board: createBoard(), currentPair: spawnPair(draw(rng, colors)), nextQueue: [draw(rng, colors), draw(rng, colors)], rng, colors, score: 0, chain: 0, maxChain: 0, phase: 'falling', pendingGarbage: 0,
    lockDelayTicks, lockDelayRemaining: lockDelayTicks, lockResetsUsed: 0, garbageLeftover: 0, chainScore: 0,
  };
}
function spawnNext(state: GameState): GameState {
  if (!isEmpty(state.board, SPAWN_X, SPAWN_Y) || !isEmpty(state.board, SPAWN_X, 0)) return { ...state, currentPair: null, phase: 'gameover' };
  const rng = state.rng.clone();
  return { ...state, rng, currentPair: spawnPair(state.nextQueue[0]!), nextQueue: [state.nextQueue[1]!, draw(rng, state.colors)], phase: 'falling', chain: 0, lockDelayRemaining: state.lockDelayTicks, lockResetsUsed: 0 };
}
export function queueGarbage(state: GameState, count: number): GameState {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a nonnegative integer');
  return { ...state, pendingGarbage: state.pendingGarbage + count };
}
/** The current pair cannot move down one row. False when there is no pair or the phase is not 'falling'. */
export function isGrounded(state: GameState): boolean {
  const pair = state.currentPair;
  return state.phase === 'falling' && pair !== null && movePair(state.board, pair, 0, 1) === pair;
}
function lockCurrent(state: GameState, pair: Pair, score: number): GameState {
  return { ...state, board: lockPair(state.board, pair), currentPair: null, score, chain: 0, chainScore: 0, phase: 'resolving' };
}
const refilled = (state: GameState): GameState => ({ ...state, lockDelayRemaining: state.lockDelayTicks, lockResetsUsed: 0 });
const samePlace = (a: Pair, b: Pair): boolean => a.x === b.x && a.y === b.y && a.orientation === b.orientation;
/** Applies a successful move/rotate. A quickTurn-only change is a failed rotate and costs nothing. */
function shift(state: GameState, pair: Pair, moved: Pair): GameState {
  if (!samePlace(pair, moved)) {
    const next = { ...state, currentPair: moved };
    if (!isGrounded(state)) return next;
    if (!isGrounded(next)) return refilled(next);
    if (state.lockResetsUsed < MAX_LOCK_RESETS) return { ...next, lockDelayRemaining: state.lockDelayTicks, lockResetsUsed: state.lockResetsUsed + 1 };
    return next;
  }
  return moved === pair ? state : { ...state, currentPair: moved };
}
export function act(state: GameState, action: Action): GameState {
  const pair = state.currentPair;
  if (state.phase !== 'falling' || !pair) return state;
  if (action === 'rotateCW' || action === 'rotateCCW') return shift(state, pair, rotatePair(state.board, pair, action === 'rotateCW' ? 1 : -1));
  if (action === 'moveLeft' || action === 'moveRight') return shift(state, pair, movePair(state.board, pair, action === 'moveLeft' ? -1 : 1, 0));
  if (action === 'lockTick') {
    if (!isGrounded(state)) return state.lockDelayRemaining === state.lockDelayTicks && state.lockResetsUsed === 0 ? state : refilled(state);
    if (state.lockDelayTicks === 0 || state.lockDelayRemaining <= 1) return lockCurrent(state, pair, state.score);
    return { ...state, lockDelayRemaining: state.lockDelayRemaining - 1 };
  }
  let current = pair;
  let distance = 0;
  do {
    const next = movePair(state.board, current, 0, 1);
    if (next === current) break;
    current = next; distance++;
  } while (action === 'hardDrop');
  if (action === 'hardDrop') return lockCurrent(state, current, state.score);
  if (distance > 0) return { ...refilled(state), currentPair: current, score: action === 'softDrop' ? state.score + distance : state.score };
  // Grounded gravity tick and soft drop never lock and never consume lock delay.
  // lockTick is the only action that locks a resting pair, including when lockDelayTicks is 0.
  return state;
}
export const moveLeft = (state: GameState): GameState => act(state, 'moveLeft');
export const moveRight = (state: GameState): GameState => act(state, 'moveRight');
export const rotateCW = (state: GameState): GameState => act(state, 'rotateCW');
export const rotateCCW = (state: GameState): GameState => act(state, 'rotateCCW');
export const softDrop = (state: GameState): GameState => act(state, 'softDrop');
export const hardDrop = (state: GameState): GameState => act(state, 'hardDrop');
export const tick = (state: GameState): GameState => act(state, 'tick');
export const lockTick = (state: GameState): GameState => act(state, 'lockTick');
/** One call pops exactly one wave and settles it. A subsequent empty call ends the chain:
 * its total score plus the carried leftover becomes garbage, which first cancels incoming
 * pendingGarbage; any excess is reported as outgoingGarbage. Remaining incoming garbage
 * (up to 30) is then dropped and the next pair spawns. */
export function stepResolve(state: GameState): ResolveResult {
  if (state.phase !== 'resolving') return { state, events: [], outgoingGarbage: 0 };
  const groups = findGroups(state.board);
  if (!groups.length) {
    const { count, leftover } = computeGarbage(state.chainScore + state.garbageLeftover);
    const { sent, remainingIncoming } = offsetGarbage(count, state.pendingGarbage);
    state = { ...state, garbageLeftover: leftover, chainScore: 0, pendingGarbage: remainingIncoming };
    if (state.pendingGarbage > 0) {
      const rng = state.rng.clone();
      const drop = Math.min(30, state.pendingGarbage);
      state = { ...state, rng, board: dropGarbage(state.board, drop, rng), pendingGarbage: state.pendingGarbage - drop };
    }
    return { state: spawnNext(state), events: [], outgoingGarbage: sent };
  }
  const chain = state.chain + 1;
  const scoreGained = scoreStep(groups, chain);
  const popped = groups.flatMap(group => group.cells.map(p => ({ ...p, color: group.color })));
  return {
    state: { ...state, board: applyGravity(clearGroups(state.board, groups)), chain, maxChain: Math.max(state.maxChain, chain), score: state.score + scoreGained, chainScore: state.chainScore + scoreGained },
    events: [{ popped, chain, scoreGained, groups, colors: new Set(groups.map(g => g.color)).size }],
    outgoingGarbage: 0,
  };
}
