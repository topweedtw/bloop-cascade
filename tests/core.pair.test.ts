import { describe, expect, it } from 'vitest';
import { canPlace, createBoard, lockPair, movePair, pairCells, rotatePair, spawnPair, type Pair } from '../src/core';
const pair = (overrides: Partial<Pair> = {}): Pair => ({ ...spawnPair({ pivot: 0, child: 1 }), x: 2, y: 6, ...overrides });
describe('pairs', () => {
  it('spawns pivot in the top visible row and child above', () => { expect(pairCells(spawnPair({ pivot: 0, child: 1 }))).toEqual([{ x: 2, y: 1 }, { x: 2, y: 0 }]); });
  it.each([['up', 2, 5], ['right', 3, 6], ['down', 2, 7], ['left', 1, 6]] as const)('maps %s orientation', (orientation, x, y) => expect(pairCells(pair({ orientation }))[1]).toEqual({ x, y }));
  it('moves within walls and rejects occupied cells', () => { const b = createBoard(); const p = pair({ x: 0 }); expect(movePair(b, p, -1, 0)).toBe(p); expect(movePair(b, p, 1, 0).x).toBe(1); b[5]![1] = 'garbage'; expect(movePair(b, p, 1, 0)).toBe(p); const right = pair({ x: 5 }); expect(movePair(b, right, 1, 0)).toBe(right); });
  it('rotates in both directions and returns after four turns', () => { const b = createBoard(); const p = pair(); expect(rotatePair(b, p, 1).orientation).toBe('right'); expect(rotatePair(b, p, -1).orientation).toBe('left'); let r = p; for (let i = 0; i < 4; i++) r = rotatePair(b, r, 1); expect(r).toEqual(p); });
  it.each([[0, -1, 1, 'left'], [5, 1, 4, 'right']] as const)('kicks away from wall at %i', (x, direction, expected, orientation) => { const r = rotatePair(createBoard(), pair({ x }), direction); expect(r.x).toBe(expected); expect(r.orientation).toBe(orientation); });
  it('kicks away from a blob', () => { const b = createBoard(); b[6]![3] = 2; const r = rotatePair(b, pair(), 1); expect(r.x).toBe(1); expect(r.orientation).toBe('right'); });
  it('kicks up when rotating into floor', () => { const r = rotatePair(createBoard(), pair({ y: 12, orientation: 'right' }), 1); expect(r.y).toBe(11); expect(r.orientation).toBe('down'); });
  it('kicks up when rotating down into a blob', () => { const b = createBoard(); b[7]![2] = 3; expect(rotatePair(b, pair({ orientation: 'right' }), 1)).toMatchObject({ y: 5, orientation: 'down' }); });
  it('rejects a blocked kick', () => { const b = createBoard(); b[7]![2] = 0; b[5]![2] = 1; const p = pair({ orientation: 'right' }); expect(rotatePair(b, p, 1)).toBe(p); });
  it.each([1, -1] as const)('quick turns on the second failed rotation (%i)', direction => {
    const b = createBoard(); for (let y = 0; y < 13; y++) { b[y]![1] = 3; b[y]![3] = 3; }
    const p = pair(); const first = rotatePair(b, p, direction); expect(first).toMatchObject({ orientation: 'up', quickTurn: true });
    const second = rotatePair(b, first, direction); expect(second).toMatchObject({ x: 2, y: 5, orientation: 'down', quickTurn: false }); expect(canPlace(b, second)).toBe(true);
    expect(rotatePair(b, rotatePair(b, second, direction), direction)).toEqual(p);
  });
  it('clears the quick-turn flag after a successful rotation', () => expect(rotatePair(createBoard(), pair({ quickTurn: true }), 1).quickTurn).toBe(false));
  it('splits a horizontal pair onto columns of different heights', () => { const b = createBoard(); b[12]![2] = 2; b[11]![2] = 2; const result = lockPair(b, pair({ orientation: 'right' })); expect(result[10]![2]).toBe(0); expect(result[12]![3]).toBe(1); expect(b[6]![2]).toBeNull(); });
  it.each([['up', 1, 0], ['down', 0, 1]] as const)('preserves order when locking %s', (orientation, top, bottom) => { const result = lockPair(createBoard(), pair({ orientation })); expect(result[11]![2]).toBe(top); expect(result[12]![2]).toBe(bottom); });
});
