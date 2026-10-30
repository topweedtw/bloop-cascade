import { describe, expect, it } from 'vitest';
import { colorBonus, groupBonus, scoreStep, type Group } from '../src/core';
const group = (size: number, color = 0): Group => ({ color, cells: Array.from({ length: size }, (_, x) => ({ x, y: 12 })) });
describe('scoring', () => {
  it.each([[4, 0], [5, 2], [6, 3], [7, 4], [8, 5], [9, 6], [10, 7], [11, 10], [20, 10]])('size %i has bonus %i', (size, bonus) => expect(groupBonus(size)).toBe(bonus));
  it.each([[1, 0], [2, 3], [3, 6], [4, 12], [5, 24]])('%i colors have bonus %i', (count, bonus) => expect(colorBonus(count)).toBe(bonus));
  it.each([0, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 480, 512])('uses chain power %i', power => {
    const powers = [0, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 480, 512];
    expect(scoreStep([group(4)], powers.indexOf(power) + 1)).toBe(40 * Math.max(1, power));
  });
  it('caps chain power after chain 19', () => expect(scoreStep([group(4)], 100)).toBe(20480));
  it('sums group bonuses and counts distinct colors', () => { expect(scoreStep([group(5), group(6), group(4, 1)], 2)).toBe(150 * (8 + 2 + 3 + 3)); expect(scoreStep([group(4), group(4)], 1)).toBe(80); });
  it('clamps the combined multiplier to 999', () => expect(scoreStep(Array.from({ length: 60 }, () => group(11)), 19)).toBe(6600 * 999));
  it('scores zero for no cleared groups', () => expect(scoreStep([], 1)).toBe(0));
});
