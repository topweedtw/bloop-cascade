import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG, initialTouchModel, nextDueAt, touchAdvance, touchReduce, touchReset,
  type Intent, type TouchEvt,
} from '../src/ui/input-core';
import holdLeft from './fixtures/touch-traces/hold-left-tap-cw.json';
import thirdFinger from './fixtures/touch-traces/third-finger-left.json';
import twoFingers from './fixtures/touch-traces/two-fingers-right.json';
import cancel from './fixtures/touch-traces/cancel-mid-hold.json';
import drift from './fixtures/touch-traces/drift-out-of-zone.json';
import slide from './fixtures/touch-traces/slide-between-keys.json';
import quickTurn from './fixtures/touch-traces/quick-turn-double-tap.json';
import reset from './fixtures/touch-traces/reset-on-blur.json';

type TraceEvent = TouchEvt | { t: number; type: 'reset' };
interface Trace {
  name: string;
  events: TraceEvent[];
  endT: number;
  expect: { t: number; intent: Intent }[];
}

// Handwritten client coordinates for spec 2.3's 390×844 endless deck:
// x≈15–206 stick, x≈218–375 buttons, y≈688–832 deck.
// JSON imports widen string literals; the trace schema is asserted at this boundary.
const traces = [holdLeft, thirdFinger, twoFingers, cancel, drift, slide, quickTurn, reset] as Trace[];

describe('touch trace replay', () => {
  it.each(traces)('$name', trace => {
    let model = initialTouchModel();
    const actual: Trace['expect'] = [];
    const record = (t: number, intents: Intent[]) => {
      actual.push(...intents.map(intent => ({ t, intent })));
    };
    const advanceThrough = (until: number) => {
      for (;;) {
        const dueTimes = Object.values(model.repeat)
          .map(state => nextDueAt(state, DEFAULT_CONFIG))
          .filter((t): t is number => t !== null);
        if (dueTimes.length === 0) return;
        const due = Math.min(...dueTimes);
        if (due > until) return;
        const result = touchAdvance(model, due, DEFAULT_CONFIG);
        model = result.m;
        record(due, result.intents);
      }
    };

    let previousT = 0;
    for (const event of trace.events) {
      expect(event.t).toBeGreaterThanOrEqual(previousT);
      advanceThrough(event.t); // Inclusive: repeats precede events at the same time.
      if (event.type === 'reset') {
        model = touchReset(model);
      } else {
        const result = touchReduce(model, event, DEFAULT_CONFIG);
        model = result.m;
        record(event.t, result.intents);
      }
      previousT = event.t;
    }
    expect(trace.endT).toBeGreaterThanOrEqual(previousT);
    advanceThrough(trace.endT);
    expect(actual).toEqual(trace.expect);
    if (trace.name === 'hold-left-tap-cw') {
      expect(actual.filter(e => e.intent === 'left').map(e => e.t))
        .toEqual([0, 235, 300, 365, 430, 495]);
    }
  });
});
