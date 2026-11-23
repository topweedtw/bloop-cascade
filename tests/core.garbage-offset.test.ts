import { describe, expect, it } from 'vitest';
import { createGame, hardDrop, offsetGarbage, queueGarbage, stepResolve, type GameState } from '../src/core';
const resolving = (): GameState => ({ ...createGame({ seed: 1 }), currentPair: null, phase: 'resolving' });
/** A board that pops once for 40 points (four blobs of color 0). */
const smallPop = (): GameState => { const game = resolving(); for (let x = 0; x < 4; x++) game.board[12]![x] = 0; return game; };
/** A board where one wave of four scores 40, then a chain step scores 320: 360 total, 5 garbage, 10 leftover. */
const twoStep = (): GameState => { const game = resolving(); for (let y = 9; y <= 12; y++) game.board[y]![0] = 0; game.board[8]![0] = 1; for (let x = 1; x < 4; x++) game.board[12]![x] = 1; return game; };
const finish = (game: GameState): { state: GameState; outgoing: number[]; waves: number } => {
  const outgoing: number[] = []; let waves = 0; let state = game;
  for (;;) { const r = stepResolve(state); outgoing.push(r.outgoingGarbage); state = r.state; if (!r.events.length) return { state, outgoing, waves }; waves++; }
};
describe('offsetGarbage', () => {
  it.each([[5, 3, 2, 0], [3, 3, 0, 0], [2, 5, 0, 3], [0, 0, 0, 0], [0, 4, 0, 4], [4, 0, 4, 0]])('offsets %i against %i', (out, inc, sent, rest) => expect(offsetGarbage(out, inc)).toEqual({ sent, remainingIncoming: rest }));
  it.each([[-1, 0], [0, -1], [1.5, 0], [0, 2.5], [NaN, 0], [0, Infinity]])('rejects %s/%s', (a, b) => expect(() => offsetGarbage(a, b)).toThrow(RangeError));
});
describe('chain-end garbage', () => {
  it('starts with no leftover and no chain score', () => expect(createGame()).toMatchObject({ garbageLeftover: 0, chainScore: 0 }));
  it('accumulates chain score across waves and reports outgoing only when the chain ends', () => {
    const first = stepResolve(twoStep());
    expect(first.outgoingGarbage).toBe(0);
    expect(first.state.chainScore).toBe(40);
    const second = stepResolve(first.state);
    expect(second.outgoingGarbage).toBe(0);
    expect(second.state).toMatchObject({ chainScore: 360, pendingGarbage: 0 });
    const done = stepResolve(second.state);
    expect(done.events).toEqual([]);
    expect(done.outgoingGarbage).toBe(5);
    expect(done.state).toMatchObject({ chainScore: 0, garbageLeftover: 10 });
    expect(done.state.phase).toBe('falling');
  });
  it('ignores soft-drop points', () => {
    const locked = { ...smallPop(), score: 500 };
    expect(finish(locked).outgoing).toEqual([0, 0]);
  });
  it('carries leftover across two chains', () => {
    const one = finish(twoStep());
    expect(one.outgoing.at(-1)).toBe(5);
    expect(one.state.garbageLeftover).toBe(10);
    // 10 carried + 40 = 50 < 70, then 50 + 40 = 90 -> 1 garbage, leftover 20.
    let state: GameState = { ...one.state, garbageLeftover: 50, currentPair: null, phase: 'resolving', board: smallPop().board };
    const next = finish(state);
    expect(next.outgoing.at(-1)).toBe(1);
    expect(next.state.garbageLeftover).toBe(20);
    state = { ...next.state, currentPair: null, phase: 'resolving', board: smallPop().board };
    const third = finish(state);
    expect(third.outgoing.at(-1)).toBe(0);
    expect(third.state.garbageLeftover).toBe(60);
  });
  it('a lock without pops sends nothing and keeps the leftover', () => {
    const game = { ...hardDrop({ ...createGame({ seed: 4 }), garbageLeftover: 33 }) };
    const done = stepResolve(game);
    expect(done.outgoingGarbage).toBe(0);
    expect(done.state.garbageLeftover).toBe(33);
  });
  it('offsets exactly: outgoing larger than incoming sends the difference', () => {
    const game = queueGarbage(twoStep(), 2);
    const result = finish(game);
    expect(result.outgoing.at(-1)).toBe(3);
    expect(result.state.pendingGarbage).toBe(0);
    expect(result.state.board.flat()).not.toContain('garbage');
  });
  it('offsets exactly: equal amounts cancel', () => {
    const result = finish(queueGarbage(twoStep(), 5));
    expect(result.outgoing.at(-1)).toBe(0);
    expect(result.state.board.flat()).not.toContain('garbage');
  });
  it('offsets exactly: larger incoming leaves a remainder that is dropped', () => {
    const result = finish(queueGarbage(twoStep(), 9));
    expect(result.outgoing.at(-1)).toBe(0);
    expect(result.state.pendingGarbage).toBe(0);
    expect(result.state.board.flat().filter(c => c === 'garbage')).toHaveLength(4);
  });
  it('drops at most 30 of the remainder and keeps the rest pending', () => {
    const result = finish(queueGarbage(twoStep(), 45));
    expect(result.state.board.flat().filter(c => c === 'garbage')).toHaveLength(30);
    expect(result.state.pendingGarbage).toBe(10);
  });
  it('does not touch pending garbage until the chain ends', () => {
    const first = stepResolve(queueGarbage(twoStep(), 3));
    expect(first.state.pendingGarbage).toBe(3);
  });
  it('is deterministic and does not mutate the input', () => {
    const game = queueGarbage(twoStep(), 2);
    const snapshot = structuredClone(game);
    expect(finish(game)).toEqual(finish(game));
    expect(game).toEqual(snapshot);
  });
});
