import { describe, expect, it } from 'vitest';
import { computeGarbage, createBoard, createRng, dropGarbage, type Board } from '../src/core';
const countGarbage = (board: Board): number => board.flat().filter(c => c === 'garbage').length;
describe('seeded random generator', () => {
  it('has a stable reference sequence', () => { const rng = createRng(1); expect(Array.from({ length: 3 }, () => rng.next())).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]); });
  it('repeats seeds and separates different seeds', () => { const sequence = (seed: number) => { const rng = createRng(seed); return Array.from({ length: 100 }, () => rng.next()); }; expect(sequence(42)).toEqual(sequence(42)); expect(sequence(42)).not.toEqual(sequence(43)); expect(sequence(0).every(n => n >= 0 && n < 1)).toBe(true); });
  it('clones at the current position without sharing mutation', () => { const rng = createRng(42); rng.next(); const copy = rng.clone(); expect(copy.next()).toBe(rng.next()); const previous = rng.state; copy.next(); expect(rng.state).toBe(previous); });
  it('draws integers within the exclusive limit', () => { const rng = createRng(3); const values = Array.from({ length: 1000 }, () => rng.int(5)); expect(new Set(values)).toEqual(new Set([0, 1, 2, 3, 4])); expect(rng.int(1)).toBe(0); });
  it.each([0, -1, 1.5, Infinity, NaN])('rejects invalid integer limit %s', limit => expect(() => createRng().int(limit)).toThrow(RangeError));
});
describe('garbage', () => {
  it.each([[0, 0, 0], [69, 0, 69], [70, 1, 0], [149, 2, 9]])('converts %i score', (score, count, leftover) => expect(computeGarbage(score)).toEqual({ count, leftover }));
  it('supports custom target and carrying a remainder', () => { expect(computeGarbage(125, 50)).toEqual({ count: 2, leftover: 25 }); const first = computeGarbage(100); expect(computeGarbage(first.leftover + 40)).toEqual({ count: 1, leftover: 0 }); });
  it.each([[-1, 70], [Infinity, 70], [NaN, 70], [10, 0], [10, -5], [10, Infinity]])('rejects invalid conversion %s/%s', (score, target) => expect(() => computeGarbage(score, target)).toThrow(RangeError));
  it('drops complete rows evenly and partial rows into distinct columns', () => { const b = dropGarbage(createBoard(), 9, createRng(1)); expect(b[12]).toEqual(Array(6).fill('garbage')); expect(b[11]!.filter(c => c === 'garbage')).toHaveLength(3); expect(countGarbage(b)).toBe(9); });
  it('caps a drop at thirty', () => { const b = dropGarbage(createBoard(), 100, createRng(1)); expect(countGarbage(b)).toBe(30); expect(b.slice(8).every(row => row.every(c => c === 'garbage'))).toBe(true); });
  it('is deterministic with seeded column selection', () => { expect(dropGarbage(createBoard(), 8, createRng(42))).toEqual(dropGarbage(createBoard(), 8, createRng(42))); expect(dropGarbage(createBoard(), 1, createRng(1))).not.toEqual(dropGarbage(createBoard(), 1, createRng(2))); });
  it('lands above the first obstruction without overwriting cells', () => { const b = createBoard(); b[5]![0] = 2; const result = dropGarbage(b, 6, createRng(1)); expect(result[4]![0]).toBe('garbage'); expect(result[5]![0]).toBe(2); expect(result[12]![0]).toBeNull(); expect(b[4]![0]).toBeNull(); });
  it('skips full columns and stops safely on a full board', () => { const b = createBoard(); for (const row of b) row.fill(0); b[0]![3] = null; const result = dropGarbage(b, 30, createRng(1)); expect(result[0]![3]).toBe('garbage'); expect(countGarbage(result)).toBe(1); expect(dropGarbage(result, 30, createRng(1))).toEqual(result); });
  it('zero drop copies the board without consuming RNG', () => { const rng = createRng(1); const b = createBoard(); expect(dropGarbage(b, 0, rng)).toEqual(b); expect(rng.state).toBe(1); });
  it.each([-1, 1.5, NaN, Infinity])('rejects invalid drop count %s', count => expect(() => dropGarbage(createBoard(), count, createRng())).toThrow(RangeError));
});
