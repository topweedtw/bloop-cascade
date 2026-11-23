import { describe, expect, it } from 'vitest';
import { applyOutgoing, battleWinner, cpuSeed, createBattle, createGame, setSide, stepBattleResolve, type BattleState, type GameState } from '../src/core';
const resolvingWith = (game: GameState, chain: 'twoStep' | 'none'): GameState => {
  const state: GameState = { ...game, currentPair: null, phase: 'resolving' };
  if (chain === 'twoStep') { for (let y = 9; y <= 12; y++) state.board[y]![0] = 0; state.board[8]![0] = 1; for (let x = 1; x < 4; x++) state.board[12]![x] = 1; }
  return state;
};
const over = (game: GameState): GameState => ({ ...game, currentPair: null, phase: 'gameover' });
describe('createBattle', () => {
  it('is deterministic and starts with no winner', () => { expect(createBattle({ seed: 7 })).toEqual(createBattle({ seed: 7 })); expect(createBattle({ seed: 7 }).winner).toBeNull(); });
  it('derives a different, reproducible CPU seed', () => {
    const battle = createBattle({ seed: 7 });
    expect(cpuSeed(7)).toBe((7 ^ 0x9e3779b9) >>> 0);
    expect(battle.cpu).toEqual(createGame({ seed: cpuSeed(7) }));
    expect(battle.player).toEqual(createGame({ seed: 7 }));
    expect(battle.cpu.nextQueue).not.toEqual(battle.player.nextQueue);
  });
  it('gives each side its own RNG', () => { const battle = createBattle({ seed: 3 }); expect(battle.player.rng).not.toBe(battle.cpu.rng); battle.player.rng.next(); expect(battle.cpu.rng.state).toBe(createGame({ seed: cpuSeed(3) }).rng.state); });
  it('passes colors and lockDelayTicks to both sides', () => { const battle = createBattle({ colors: 5, lockDelayTicks: 6 }); for (const g of [battle.player, battle.cpu]) expect(g).toMatchObject({ colors: 5, lockDelayTicks: 6 }); });
});
describe('sending garbage', () => {
  it('applyOutgoing queues on the opponent only', () => {
    const battle = createBattle({ seed: 1 });
    const sent = applyOutgoing(battle, 'player', 4);
    expect(sent.cpu.pendingGarbage).toBe(4);
    expect(sent.player.pendingGarbage).toBe(0);
    expect(applyOutgoing(sent, 'cpu', 2).player.pendingGarbage).toBe(2);
    expect(battle.cpu.pendingGarbage).toBe(0);
  });
  it('rejects invalid amounts', () => expect(() => applyOutgoing(createBattle(), 'player', -1)).toThrow(RangeError));
  it('sends only when the sender chain ends', () => {
    let battle: BattleState = setSide(createBattle({ seed: 1 }), 'player', resolvingWith(createBattle({ seed: 1 }).player, 'twoStep'));
    for (let i = 0; i < 2; i++) { const step = stepBattleResolve(battle, 'player'); expect(step.events).toHaveLength(1); expect(step.outgoingGarbage).toBe(0); battle = step.battle; expect(battle.cpu.pendingGarbage).toBe(0); }
    const end = stepBattleResolve(battle, 'player');
    expect(end.events).toEqual([]);
    expect(end.outgoingGarbage).toBe(5);
    expect(end.battle.cpu.pendingGarbage).toBe(5);
    expect(end.battle.player.pendingGarbage).toBe(0);
  });
  it('incoming garbage is offset by the receiver\'s own chain before it drops', () => {
    let battle = applyOutgoing(createBattle({ seed: 1 }), 'player', 2);
    battle = setSide(battle, 'cpu', resolvingWith(battle.cpu, 'twoStep'));
    let end = stepBattleResolve(battle, 'cpu');
    while (end.events.length) end = stepBattleResolve(end.battle, 'cpu');
    expect(end.outgoingGarbage).toBe(3);
    expect(end.battle.player.pendingGarbage).toBe(3);
    expect(end.battle.cpu.pendingGarbage).toBe(0);
    expect(end.battle.cpu.board.flat()).not.toContain('garbage');
  });
  it('incoming garbage drops when the receiver resolution ends without a chain', () => {
    let battle = applyOutgoing(createBattle({ seed: 1 }), 'player', 3);
    battle = setSide(battle, 'cpu', resolvingWith(battle.cpu, 'none'));
    const end = stepBattleResolve(battle, 'cpu');
    expect(end.battle.cpu.board.flat().filter(c => c === 'garbage')).toHaveLength(3);
    expect(end.battle.cpu.pendingGarbage).toBe(0);
  });
});
describe('winner', () => {
  const fresh = createBattle({ seed: 1 });
  it('is null while both live', () => expect(battleWinner(fresh)).toBeNull());
  it('the other side wins when one reaches game over', () => {
    expect(setSide(fresh, 'player', over(fresh.player)).winner).toBe('cpu');
    expect(setSide(fresh, 'cpu', over(fresh.cpu)).winner).toBe('player');
  });
  it('both over is a draw', () => expect(setSide(setSide(fresh, 'player', over(fresh.player)), 'cpu', over(fresh.cpu)).winner).toBe('draw'));
  it('stepBattleResolve detects a top-out', () => {
    const blocked = resolvingWith(fresh.player, 'none'); blocked.board[1]![2] = 0;
    const end = stepBattleResolve(setSide(fresh, 'player', blocked), 'player');
    expect(end.battle.player.phase).toBe('gameover');
    expect(end.battle.winner).toBe('cpu');
  });
  it('a top-out caused in the same step as a send still reports the send', () => {
    const state = resolvingWith(fresh.player, 'twoStep'); for (let y = 0; y <= 11; y++) state.board[y]![2] = 2 + (y % 2);
    let battle = setSide(fresh, 'player', state); let end = stepBattleResolve(battle, 'player');
    while (end.events.length) { battle = end.battle; end = stepBattleResolve(battle, 'player'); }
    expect(end.battle.winner).toBe('cpu');
    expect(end.battle.cpu.pendingGarbage).toBe(end.outgoingGarbage);
  });
});
