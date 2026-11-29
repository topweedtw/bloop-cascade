// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { popFrame } from '../src/ui/renderer';

describe('popFrame (default motion)', () => {
  it('starts as a full-size white flash', () => {
    expect(popFrame(0, false)).toEqual({ scale: 1, flash: true, alpha: 1, stars: true, rise: 0 });
  });

  it('keeps flashing at 0.2 without shrinking', () => {
    const f = popFrame(0.2, false);
    expect(f.flash).toBe(true);
    expect(f.scale).toBe(1);
    expect(f.rise).toBe(0.2);
  });

  it('shrinks without flashing at 0.5', () => {
    const f = popFrame(0.5, false);
    expect(f.scale).toBeCloseTo(1 - 0.15 / 0.65, 10);
    expect(f.scale).toBeLessThan(1);
    expect(f.flash).toBe(false);
    expect(f.stars).toBe(true);
    expect(f.alpha).toBe(1);
    expect(f.rise).toBe(0.5);
  });

  it('ends at scale 0', () => {
    const f = popFrame(1, false);
    expect(f.scale).toBeCloseTo(0, 10);
    expect(f.flash).toBe(false);
    expect(f.alpha).toBe(1);
    expect(f.stars).toBe(true);
    expect(f.rise).toBe(1);
  });
});

describe('popFrame (reduced motion)', () => {
  const steps = [0, 0.1, 0.2, 0.35, 0.5, 0.75, 0.9, 1];

  it('never flashes, shrinks, emits stars or rises', () => {
    for (const p of steps) {
      const f = popFrame(p, true);
      expect(f.scale).toBe(1);
      expect(f.flash).toBe(false);
      expect(f.stars).toBe(false);
      expect(f.rise).toBe(0);
    }
  });

  it('fades out monotonically from 1 to 0', () => {
    expect(popFrame(0, true).alpha).toBe(1);
    expect(popFrame(1, true).alpha).toBe(0);
    for (let i = 1; i < steps.length; i++) {
      expect(popFrame(steps[i]!, true).alpha).toBeLessThan(popFrame(steps[i - 1]!, true).alpha);
    }
  });
});

describe('popFrame clamping', () => {
  it('clamps progress to 0..1', () => {
    for (const reduced of [false, true]) {
      expect(popFrame(-3, reduced)).toEqual(popFrame(0, reduced));
      expect(popFrame(7, reduced)).toEqual(popFrame(1, reduced));
    }
  });
});
