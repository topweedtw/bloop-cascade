import { describe, expect, it } from 'vitest';
import { createGame, hardDrop, isGrounded, lockTick, moveLeft, moveRight, rotateCW, softDrop, stepResolve, tick, type GameState } from '../src/core';
const grounded = (options: { lockDelayTicks?: number } = {}): GameState => { let game = createGame({ seed: 1, ...options }); for (let i = 0; i < 11; i++) game = softDrop(game); return game; };
describe('lock delay', () => {
  it('defaults to 15 ticks and accepts overrides', () => {
    expect(createGame()).toMatchObject({ lockDelayTicks: 15, lockDelayRemaining: 15, lockResetsUsed: 0 });
    expect(createGame({ lockDelayTicks: 4 })).toMatchObject({ lockDelayTicks: 4, lockDelayRemaining: 4 });
  });
  it.each([-1, 1.5, NaN])('rejects invalid lockDelayTicks %s', n => expect(() => createGame({ lockDelayTicks: n })).toThrow(RangeError));
  it('reports grounding', () => {
    expect(isGrounded(createGame())).toBe(false);
    expect(isGrounded(grounded())).toBe(true);
    expect(isGrounded({ ...grounded(), phase: 'resolving', currentPair: null })).toBe(false);
  });
  it('lockTick is a no-op outside falling or without a pair', () => {
    const resolving = hardDrop(createGame());
    expect(lockTick(resolving)).toBe(resolving);
    expect(lockTick({ ...createGame(), currentPair: null })).toMatchObject({ currentPair: null, phase: 'falling' });
  });
  it('lockTick does not lock an airborne pair and refills the delay', () => {
    const game = { ...createGame(), lockDelayRemaining: 3, lockResetsUsed: 5 };
    const next = lockTick(game);
    expect(next.phase).toBe('falling');
    expect(next).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 0 });
  });
  it('a grounded pair locks on the lockDelayTicks-th lockTick', () => {
    let game = grounded({ lockDelayTicks: 3 });
    game = lockTick(game); expect(game).toMatchObject({ phase: 'falling', lockDelayRemaining: 2 });
    game = lockTick(game); expect(game).toMatchObject({ phase: 'falling', lockDelayRemaining: 1 });
    game = lockTick(game);
    expect(game).toMatchObject({ phase: 'resolving', currentPair: null, score: 11, chain: 0 });
    expect(game.board[12]![2]).not.toBeNull();
  });
  it('gravity tick on a grounded pair neither locks nor decrements', () => {
    let game = lockTick(lockTick(grounded()));
    expect(game.lockDelayRemaining).toBe(13);
    game = tick(game);
    expect(game).toMatchObject({ phase: 'falling', lockDelayRemaining: 13, score: 11 });
    expect(game.currentPair).not.toBeNull();
  });
  it('gravity tick that falls resets delay and awards no points', () => {
    const game = tick({ ...createGame(), lockDelayRemaining: 2, lockResetsUsed: 3 });
    expect(game).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 0, score: 0 });
  });
  it('a blocked soft drop changes nothing', () => { const game = grounded(); expect(softDrop(game)).toBe(game); });
  it('a soft drop that falls refills the delay', () => { const game = softDrop({ ...createGame(), lockDelayRemaining: 2, lockResetsUsed: 1 }); expect(game).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 0, score: 1 }); });
  it('hard drop skips the remaining delay and awards no points', () => {
    const game = hardDrop(lockTick(grounded()));
    expect(game).toMatchObject({ phase: 'resolving', currentPair: null, score: 11 });
    expect(hardDrop(createGame()).score).toBe(0);
  });
  it('a grounded move refills the delay and consumes one reset', () => {
    const game = moveLeft(lockTick(lockTick(grounded())));
    expect(game.currentPair!.x).toBe(1);
    expect(game).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 1 });
  });
  it('a grounded rotate that stays grounded consumes a reset', () => {
    const game = rotateCW(lockTick(grounded()));
    expect(game.currentPair!.orientation).toBe('right');
    expect(game).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 1 });
  });
  it('moving off a ledge resets the delay and the reset count', () => {
    let game = createGame({ seed: 1 });
    game.board[12]![2] = 'garbage';
    while (!isGrounded(game)) game = softDrop(game);
    expect(game.currentPair!.y).toBe(11);
    game = { ...lockTick(lockTick(game)), lockResetsUsed: 4 };
    expect(game.lockDelayRemaining).toBe(13);
    game = moveRight(game);
    expect(isGrounded(game)).toBe(false);
    expect(game).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 0 });
  });
  it('caps lock resets at 8 but still moves', () => {
    let game = grounded();
    for (let i = 0; i < 8; i++) { game = lockTick(game); game = i % 2 ? moveRight(game) : moveLeft(game); expect(game.lockResetsUsed).toBe(i + 1); expect(game.lockDelayRemaining).toBe(15); }
    game = lockTick(lockTick(game));
    const x = game.currentPair!.x;
    game = moveRight(game);
    expect(game.currentPair!.x).toBe(x + 1);
    expect(game).toMatchObject({ lockDelayRemaining: 13, lockResetsUsed: 8 });
  });
  it('failed moves and rotates neither consume nor reset the delay', () => {
    let game = grounded();
    while (game.currentPair!.x > 0) game = moveLeft(game);
    game = lockTick(game);
    const before = game;
    const blocked = moveLeft(game);
    expect(blocked.currentPair).toEqual(before.currentPair);
    expect(blocked).toMatchObject({ lockDelayRemaining: before.lockDelayRemaining, lockResetsUsed: before.lockResetsUsed });
  });
  it('a rotate that only sets quickTurn costs nothing', () => {
    let game = createGame({ seed: 1 });
    for (const y of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) { game.board[y]![1] = 'garbage'; game.board[y]![3] = 'garbage'; }
    for (let i = 0; i < 11; i++) game = softDrop(game);
    game = lockTick(game);
    const rotated = rotateCW(game);
    expect(rotated.currentPair).toMatchObject({ orientation: 'up', quickTurn: true });
    expect(rotated).toMatchObject({ lockDelayRemaining: game.lockDelayRemaining, lockResetsUsed: 0 });
  });
  it('spawning the next pair resets the delay', () => {
    const locked = hardDrop({ ...createGame({ seed: 2 }), lockDelayRemaining: 1, lockResetsUsed: 6 });
    const spawned = stepResolve(locked).state;
    expect(spawned.phase).toBe('falling');
    expect(spawned).toMatchObject({ lockDelayRemaining: 15, lockResetsUsed: 0 });
  });
  describe('lockDelayTicks: 0', () => {
    it('a blocked gravity tick or soft drop does not lock; lockTick locks immediately when grounded', () => {
      let game = createGame({ lockDelayTicks: 0 });
      for (let i = 0; i < 11; i++) game = tick(game);
      expect(game.phase).toBe('falling');
      expect(tick(game).phase).toBe('falling');
      expect(softDrop(game)).toMatchObject({ phase: 'falling', score: 0, currentPair: game.currentPair });
      expect(lockTick(game).phase).toBe('resolving');
    });
    it('does not lock an airborne pair', () => expect(lockTick(createGame({ lockDelayTicks: 0 })).phase).toBe('falling'));
  });
});
