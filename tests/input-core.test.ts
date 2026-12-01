import { describe, expect, it } from 'vitest';
import {
  advance, DEFAULT_CONFIG, isFlick, isTap, knobOffset, nextDueAt,
  press, release, stickDown, stickMove, initialTouchModel, touchReduce, touchAdvance, touchReset,
  type TouchEvt, type RepeatState, type StickState,
} from '../src/ui/input-core';

const cfg = DEFAULT_CONFIG;
const idle = (): RepeatState => ({ held: false, pressedAt: 0, fired: 0 });
const centered = (): StickState => stickDown(0, 0, -100, cfg);

describe('input core', () => {
  it('uses the defaults in spec section 9', () => {
    expect(DEFAULT_CONFIG).toEqual({
      dasMs: 170, arrMs: 65, maxCatchUp: 2,
      stickEngagePx: 18, stickReleasePx: 12, stickTravelPx: 40, edgeClampPx: 18,
      flickMinDy: 48, flickMaxMs: 240, tapMaxPx: 12,
    });
  });

  it('fires immediately, then follows DAS and ARR until released', () => {
    const initial = press(idle(), 0);
    expect(initial.fires).toBe(1);
    let state = initial.s;
    expect(nextDueAt(state, cfg)).toBe(235);
    expect(advance(state, 170, cfg).fires).toBe(0);
    const early = advance(state, 234, cfg);
    expect(early.fires).toBe(0);
    state = early.s;
    expect(nextDueAt(state, cfg)).toBe(235);
    for (const [time, next] of [[235, 300], [300, 365], [365, 430]]) {
      const result = advance(state, time!, cfg);
      expect(result.fires).toBe(1);
      state = result.s;
      expect(nextDueAt(state, cfg)).toBe(next);
    }
    state = release(state);
    expect(advance(state, 1000, cfg).fires).toBe(0);
    expect(nextDueAt(state, cfg)).toBeNull();
  });

  it('caps catch-up at two and consumes the skipped backlog', () => {
    const result = advance(press(idle(), 0).s, 1000, cfg);
    expect(result.fires).toBe(2);
    const repeated = advance(result.s, 1000, cfg);
    expect(repeated.fires).toBe(0);
    expect(nextDueAt(repeated.s, cfg)).toBe(1015);
  });

  it('releases left and starts a fresh DAS when switching to right', () => {
    let stick = stickMove(centered(), -20, 0, cfg);
    expect(stick.dir).toBe('left');
    const left = press(idle(), 0);
    expect(left.fires).toBe(1);
    const switchAt = 100;
    stick = stickMove(stick, 20, 0, cfg);
    expect(stick.dir).toBe('right');
    // The caller coordinates direction changes, as required by the pure API.
    const stoppedLeft = release(left.s);
    const right = press(idle(), switchAt);
    expect(right.fires).toBe(1);
    expect(nextDueAt(right.s, cfg)).toBe(switchAt + 235);
    expect(advance(right.s, switchAt + 234, cfg).fires).toBe(0);
    expect(advance(right.s, switchAt + 235, cfg).fires).toBe(1);
    for (const time of [switchAt, 170, switchAt + 235, 1000]) {
      expect(advance(stoppedLeft, time, cfg).fires).toBe(0);
    }
  });

  it('engages at 18px and releases below 12px with hysteresis', () => {
    let stick = stickMove(centered(), 17.9, 0, cfg);
    expect(stick.dir).toBeNull();
    stick = stickMove(stick, 18, 0, cfg);
    expect(stick.dir).toBe('right');
    stick = stickMove(stick, 12, 0, cfg);
    expect(stick.dir).toBe('right');
    stick = stickMove(stick, 11.9, 0, cfg);
    expect(stick.dir).toBeNull();
  });

  it.each([
    [-20, 19, 'left'], [-19, 20, 'down'], [0, -30, null],
  ] as const)('maps sector (%i, %i) to %s', (x, y, direction) => {
    expect(stickMove(centered(), x, y, cfg).dir).toBe(direction);
  });

  it('leashes the origin and allows reversal 18px past the new origin', () => {
    const dragged = stickMove(centered(), -100, 0, cfg);
    expect(dragged).toEqual({ originX: -60, originY: 0, dir: 'left' });
    const reversed = stickMove(dragged, -60 + 18, 0, cfg);
    expect(reversed.dir).toBe('right');
  });

  it.each([[0, 0], [18, 0], [-100, 0], [100, 100]])('caps knob travel at (%i, %i)', (x, y) => {
    const offset = knobOffset(centered(), x, y, cfg);
    const length = Math.hypot(offset.dx, offset.dy);
    // Allow only floating-point rounding at the 40px clamp boundary.
    expect(length).toBeCloseTo(Math.min(Math.hypot(x, y), 40), 12);
    expect(length).toBeLessThanOrEqual(40 + Number.EPSILON * 40);
  });

  it('clamps near the left edge and preserves a sufficiently distant origin', () => {
    const zoneLeft = 100;
    expect(stickDown(zoneLeft + 5, 30, zoneLeft, cfg)).toEqual({
      originX: zoneLeft + 18, originY: 30, dir: null,
    });
    expect(stickDown(zoneLeft + 50, 30, zoneLeft, cfg)).toEqual({
      originX: zoneLeft + 50, originY: 30, dir: null,
    });
  });

  it.each([[48, 100, false], [49, 239, true], [49, 240, false]])('checks flick (%i, %i)', (dy, time, expected) => {
    expect(isFlick(dy, time, cfg)).toBe(expected);
  });

  it.each([[11, 11, true], [12, 0, false]])('checks tap (%i, %i)', (dx, dy, expected) => {
    expect(isTap(dx, dy, cfg)).toBe(expected);
  });
});


describe('touch routing', () => {
  const event = (type: TouchEvt['type'], id: number, target: TouchEvt['target'],
    x = 100, y = 100, t = 0): TouchEvt => ({ type, id, target, x, y, t });

  it('keeps routes fixed and ignores extra stick fingers until a fresh down', () => {
    const initial = initialTouchModel();
    const first = touchReduce(initial, { ...event('down', 1, 'stick', 105), zoneLeft: 100 }, cfg).m;
    expect(first.stick?.originX).toBe(118);
    expect(initial.routes.size).toBe(0);
    let m = touchReduce(first, event('down', 2, 'stick'), cfg).m;
    const moved = touchReduce(m, event('move', 1, 'other', 98), cfg);
    expect(moved.intents).toEqual(['left']);
    expect(first.stick?.dir).toBeNull();
    m = touchReduce(moved.m, event('up', 1, 'cw'), cfg).m;
    expect(touchReduce(m, event('move', 2, 'stick', 50), cfg).intents).toEqual([]);
    expect(m.routes.get(2)).toEqual({ kind: 'ignored' });
    expect(touchReduce(m, event('down', 2, 'stick'), cfg).m.stickId).toBe(2);
  });

  it('fires buttons on each down without disturbing stick repeats or firing on slides', () => {
    let m = touchReduce(initialTouchModel(), event('down', 1, 'stick'), cfg).m;
    m = touchReduce(m, event('move', 1, 'stick', 80), cfg).m;
    for (const [id, target, intent] of [[2, 'cw', 'rotateCW'], [3, 'cw', 'rotateCW'],
      [4, 'ccw', 'rotateCCW'], [5, 'drop', 'hardDrop']] as const) {
      const result = touchReduce(m, event('down', id, target, 100, 100, 100), cfg);
      expect(result.intents).toEqual([intent]);
      m = result.m;
      expect(touchReduce(m, event('move', id, 'cw'), cfg).intents).toEqual([]);
      m = touchReduce(m, event('up', id, 'cw'), cfg).m;
    }
    expect(touchAdvance(m, 235, cfg).intents).toEqual(['left']);
    expect(m.repeat.left.fired).toBe(1);
  });

  it('switches directions immediately and stops after cancel, duplicate down or reset', () => {
    let m = touchReduce(initialTouchModel(), event('down', 1, 'stick'), cfg).m;
    m = touchReduce(m, event('move', 1, 'other', 80), cfg).m;
    const switched = touchReduce(m, event('move', 1, 'other', 100, 120, 100), cfg);
    expect(switched.intents).toEqual(['softDrop']);
    expect(switched.m.repeat.left.held).toBe(false);
    expect(touchAdvance(switched.m, 334, cfg).intents).toEqual([]);
    expect(touchAdvance(switched.m, 335, cfg).intents).toEqual(['softDrop']);
    for (const stopped of [
      touchReduce(switched.m, event('cancel', 1, 'cw'), cfg).m,
      touchReduce(switched.m, event('down', 1, 'other'), cfg).m,
      touchReset(switched.m),
    ]) {
      expect(stopped.stick).toBeNull();
      expect(touchAdvance(stopped, 1000, cfg).intents).toEqual([]);
      expect(touchReduce(stopped, event('move', 1, 'stick', 50), cfg).intents).toEqual([]);
    }
    expect(touchReset(switched.m)).toEqual(initialTouchModel());
    expect(switched.m.repeat.down.held).toBe(true);
  });
});
