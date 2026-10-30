import { describe, expect, it } from 'vitest';
import { gravityInterval, randomSeed } from '../src/ui/pacing';

describe('ui pacing helpers', () => {
  it('starts at 760ms and never goes below 130ms', () => {
    expect(gravityInterval(0, 0)).toBe(760);
    expect(gravityInterval(1e9, 1e9)).toBe(160);
    expect(gravityInterval(1e9, 1e9)).toBeGreaterThanOrEqual(130);
  });
  it('speeds up monotonically with score and time', () => {
    expect(gravityInterval(5000, 0)).toBeLessThan(gravityInterval(1000, 0));
    expect(gravityInterval(0, 120000)).toBeLessThan(gravityInterval(0, 10000));
  });
  it('ignores negative inputs', () => {
    expect(gravityInterval(-50, -50)).toBe(760);
  });
  it('produces unsigned 32-bit seeds', () => {
    expect(randomSeed(() => 0)).toBe(0);
    expect(randomSeed(() => 0.999999999)).toBeLessThanOrEqual(0xffffffff);
    expect(Number.isInteger(randomSeed())).toBe(true);
  });
});
