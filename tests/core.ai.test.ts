import { describe, expect, it } from 'vitest';
import { act, createGame, nextCpuAction, planCpuMove, spawnPair, stepResolve, type Action, type GameState } from '../src/core';
const apply = (game: GameState, plan: Action[]): GameState => plan.reduce((state, action) => act(state, action), game);
describe('planCpuMove', () => {
  it('returns [] when nothing can be placed', () => {
    const game = createGame({ seed: 1 });
    expect(planCpuMove({ ...game, phase: 'resolving', currentPair: null })).toEqual([]);
    expect(planCpuMove({ ...game, phase: 'gameover', currentPair: null })).toEqual([]);
    expect(planCpuMove({ ...game, currentPair: null })).toEqual([]);
    expect(planCpuMove({ ...game, phase: 'resolving' })).toEqual([]);
  });
  it('is deterministic and leaves the state and RNG untouched', () => {
    const game = createGame({ seed: 11 });
    const rngState = game.rng.state;
    const snapshot = structuredClone({ ...game, rng: { state: game.rng.state } });
    const plan = planCpuMove(game);
    expect(planCpuMove(game)).toEqual(plan);
    expect(planCpuMove(createGame({ seed: 11 }))).toEqual(plan);
    expect(game.rng.state).toBe(rngState);
    expect({ ...game, rng: { state: game.rng.state } }).toEqual(snapshot);
  });
  it('produces a legal plan that ends in hardDrop and locks the pair', () => {
    for (let seed = 1; seed <= 25; seed++) {
      let game = createGame({ seed });
      for (let piece = 0; piece < 12 && game.phase === 'falling'; piece++) {
        const plan = planCpuMove(game);
        expect(plan.at(-1)).toBe('hardDrop');
        expect(plan.slice(0, -1)).not.toContain('hardDrop');
        const before = apply(game, plan.slice(0, -1));
        expect(before.phase).toBe('falling');
        const locked = apply(game, plan);
        expect(locked.phase).toBe('resolving');
        expect(locked.currentPair).toBeNull();
        game = locked; while (game.phase === 'resolving') game = stepResolve(game).state;
      }
    }
  });
  it('plays a long game deterministically', () => {
    const play = (): GameState => { let game = createGame({ seed: 5 }); for (let i = 0; i < 40 && game.phase === 'falling'; i++) { game = apply(game, planCpuMove(game)); while (game.phase === 'resolving') game = stepResolve(game).state; } return game; };
    const a = play();
    expect(play()).toEqual(a);
    expect(a.score).toBeGreaterThan(0);
  });
  it('chooses an obvious pop over a worse dump', () => {
    const game = createGame({ seed: 2 });
    for (const y of [10, 11, 12]) game.board[y]![5] = 0;
    const state: GameState = { ...game, currentPair: spawnPair({ pivot: 0, child: 1 }) };
    const plan = planCpuMove(state);
    const locked = apply(state, plan);
    const result = stepResolve(locked);
    expect(result.events).toHaveLength(1);
    expect(result.events[0]!.popped.every(p => p.color === 0)).toBe(true);
    expect(result.state.score).toBeGreaterThan(0);
  });
  it('picks the pop when it needs a rotation and a wall kick', () => {
    const game = createGame({ seed: 2 });
    for (const x of [0, 1, 2]) game.board[12]![x] = 0;
    const state: GameState = { ...game, currentPair: spawnPair({ pivot: 1, child: 0 }) };
    const result = stepResolve(apply(state, planCpuMove(state)));
    expect(result.events).toHaveLength(1);
  });
});
describe('nextCpuAction', () => {
  it('returns the first action of the plan', () => {
    const game = createGame({ seed: 11 });
    expect(nextCpuAction(game)).toBe(planCpuMove(game)[0]);
    expect(nextCpuAction(game, ['moveLeft', 'hardDrop'])).toBe('moveLeft');
    expect(nextCpuAction(game, [])).toBeNull();
    expect(nextCpuAction({ ...game, currentPair: null })).toBeNull();
  });
});
