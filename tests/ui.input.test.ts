import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindGamepad, bindInput, type InputActions } from '../src/ui/input';

type Listener = (event: unknown) => void;

class FakeTarget {
  private readonly listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, fn: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatch(type: string, event: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) fn(event);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class FakeCanvas extends FakeTarget {
  private readonly captured = new Set<number>();

  setPointerCapture(id: number): void { this.captured.add(id); }
  hasPointerCapture(id: number): boolean { return this.captured.has(id); }
  releasePointerCapture(id: number): void { this.captured.delete(id); }
}

function makeActions(cellSize = 40): { actions: InputActions; calls: string[] } {
  const calls: string[] = [];
  const actions: InputActions = {
    left: () => calls.push('left'),
    right: () => calls.push('right'),
    softDrop: () => calls.push('softDrop'),
    hardDrop: () => calls.push('hardDrop'),
    rotateCW: () => calls.push('rotateCW'),
    rotateCCW: () => calls.push('rotateCCW'),
    pause: () => calls.push('pause'),
    restart: () => calls.push('restart'),
    cellSize: () => cellSize,
  };
  return { actions, calls };
}

function keyEvent(key: string, opts: { code?: string; repeat?: boolean } = {}) {
  let prevented = false;
  return {
    key,
    code: opts.code ?? key,
    repeat: opts.repeat ?? false,
    preventDefault() { prevented = true; },
    get defaultPrevented() { return prevented; },
  };
}

function pointerEvent(pointerId: number, clientX: number, clientY: number) {
  return { pointerId, clientX, clientY };
}

describe('bindInput', () => {
  it('hard drops once per upward push and supports both rotations while steering', () => {
    const { actions, calls } = makeActions();
    const control = (pad: string) => Object.assign(new FakeCanvas(), {
      dataset: { pad },
      classList: { add: vi.fn(), remove: vi.fn() },
    });
    const stick = Object.assign(control(''), {
      querySelector: () => ({ style: {} }),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const cw = control('rotate');
    const ccw = control('rotate-ccw');
    const pad = { querySelector: () => stick, querySelectorAll: () => [stick, cw, ccw] };
    const reset = bindGamepad(pad as unknown as HTMLElement, actions, () => true);
    const press = (id: number) => ({ ...pointerEvent(id, 50, 50), button: 0, preventDefault: vi.fn() });
    stick.dispatch('pointerdown', press(1));
    const move = (x: number, y: number) => stick.dispatch('pointermove', pointerEvent(1, x, y));
    move(20, 50);
    move(50, 20);
    move(50, 10);
    vi.advanceTimersByTime(500);
    expect(calls).toEqual(['left', 'hardDrop']);
    move(50, 50);
    move(50, 20);
    move(80, 50);
    cw.dispatch('pointerdown', press(2));
    ccw.dispatch('pointerdown', press(3));
    move(50, 80);
    vi.advanceTimersByTime(45);
    reset();
    vi.advanceTimersByTime(500);
    expect(calls.slice(2)).toEqual(['hardDrop', 'right', 'rotateCW', 'rotateCCW', 'softDrop', 'softDrop']);
  });

  const originalWindow = globalThis.window;
  let win: FakeTarget & {
    setTimeout: typeof setTimeout;
    clearTimeout: typeof clearTimeout;
    setInterval: typeof setInterval;
    clearInterval: typeof clearInterval;
  };
  let canvas: FakeCanvas;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    const target = new FakeTarget();
    win = Object.assign(target, {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
    });
    Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
    canvas = new FakeCanvas();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
  });

  it('ignores event.repeat for one-shot keys while calling preventDefault', () => {
    const { actions, calls } = makeActions();
    const unbind = bindInput(canvas as unknown as HTMLCanvasElement, actions);

    const cases: readonly [string, string | undefined, string][] = [
      [' ', 'Space', 'hardDrop'],
      ['ArrowUp', undefined, 'hardDrop'],
      ['z', undefined, 'rotateCCW'],
      ['Z', undefined, 'rotateCCW'],
      ['x', undefined, 'rotateCW'],
      ['X', undefined, 'rotateCW'],
      ['p', undefined, 'pause'],
      ['P', undefined, 'pause'],
      ['Escape', undefined, 'pause'],
      ['r', undefined, 'restart'],
      ['R', undefined, 'restart'],
    ];

    for (const [key, code, expected] of cases) {
      calls.length = 0;
      const first = keyEvent(key, { code, repeat: false });
      const repeated = keyEvent(key, { code, repeat: true });
      win.dispatch('keydown', first);
      win.dispatch('keydown', repeated);
      expect(first.defaultPrevented).toBe(true);
      expect(repeated.defaultPrevented).toBe(true);
      expect(calls, `key "${key}"`).toEqual([expected]);
    }
    unbind();
  });

  it('repeats held directional keys at 0 / 235 / 300ms and stops on keyup, blur, and cleanup', () => {
    const { actions, calls } = makeActions();
    const unbind = bindInput(canvas as unknown as HTMLCanvasElement, actions);

    // Trigger at t=0, timeout fires at 170ms starting a 65ms interval -> repeats at 235ms, 300ms, 365ms.
    win.dispatch('keydown', keyEvent('ArrowLeft'));
    win.dispatch('keydown', keyEvent('ArrowLeft', { repeat: true }));
    expect(calls).toEqual(['left']);

    vi.advanceTimersByTime(234);
    expect(calls).toEqual(['left']);
    vi.advanceTimersByTime(1);
    expect(calls).toEqual(['left', 'left']);
    vi.advanceTimersByTime(65);
    expect(calls).toEqual(['left', 'left', 'left']);

    win.dispatch('keyup', keyEvent('ArrowLeft'));
    vi.advanceTimersByTime(500);
    expect(calls).toHaveLength(3);

    // Window blur must clear held repeat timers so keys never stick.
    calls.length = 0;
    win.dispatch('keydown', keyEvent('ArrowRight'));
    expect(calls).toEqual(['right']);
    win.dispatch('blur', {});
    vi.advanceTimersByTime(500);
    expect(calls).toEqual(['right']);

    // Cleanup unbinds all listeners and clears any active timers.
    calls.length = 0;
    win.dispatch('keydown', keyEvent('ArrowDown'));
    expect(calls).toEqual(['softDrop']);
    unbind();
    vi.advanceTimersByTime(500);
    expect(calls).toEqual(['softDrop']);
    expect(win.listenerCount('keydown')).toBe(0);
    expect(win.listenerCount('keyup')).toBe(0);
    expect(win.listenerCount('blur')).toBe(0);
    expect(canvas.listenerCount('pointerdown')).toBe(0);
    expect(canvas.listenerCount('pointercancel')).toBe(0);
  });

  it('ignores implicitly captured touches until enabled and tracks only one finger', () => {
    const { actions, calls } = makeActions();
    let enabled = false;
    const unbind = bindInput(canvas as unknown as HTMLCanvasElement, actions, () => enabled);
    const touch = (id: number, x: number, y: number) => ({ ...pointerEvent(id, x, y), pointerType: 'touch' });
    canvas.setPointerCapture(1);
    canvas.dispatch('pointerdown', touch(1, 0, 0));
    canvas.dispatch('pointermove', touch(1, 40, 60));
    canvas.dispatch('pointerup', touch(1, 40, 60));
    expect(calls).toEqual([]);

    enabled = true;
    canvas.dispatch('pointerdown', touch(2, 50, 50));
    canvas.dispatch('pointerdown', touch(3, 100, 100));
    canvas.dispatch('pointerup', touch(3, 100, 100));
    canvas.dispatch('pointermove', touch(2, 30, 50));
    canvas.dispatch('pointermove', touch(2, 50, 70));
    canvas.dispatch('pointerup', touch(2, 50, 110));
    canvas.dispatch('pointerdown', touch(4, 50, 50));
    canvas.dispatch('pointerup', touch(4, 50, 50));
    expect(calls).toEqual(['left', 'right', 'softDrop', 'hardDrop', 'rotateCW']);
    unbind();
  });

  it('releases pointer capture on pointercancel without dispatching tap or flick actions', () => {
    const { actions, calls } = makeActions();
    const unbind = bindInput(canvas as unknown as HTMLCanvasElement, actions);

    // Stationary cancel must NOT rotateCW.
    canvas.dispatch('pointerdown', pointerEvent(1, 100, 100));
    expect(canvas.hasPointerCapture(1)).toBe(true);
    canvas.dispatch('pointercancel', pointerEvent(1, 100, 100));
    expect(canvas.hasPointerCapture(1)).toBe(false);
    expect(calls).toEqual([]);

    // Fast downward flick followed by cancel must NOT hardDrop.
    canvas.dispatch('pointerdown', pointerEvent(2, 100, 100));
    canvas.dispatch('pointercancel', pointerEvent(2, 100, 200));
    expect(canvas.hasPointerCapture(2)).toBe(false);
    expect(calls).toEqual([]);

    unbind();
  });

  it('handles tap rotate, horizontal/vertical drag steps, and fast downward flick', () => {
    const { actions, calls } = makeActions(40); // threshold = max(18, 40/2) = 20
    const unbind = bindInput(canvas as unknown as HTMLCanvasElement, actions);

    // Tap -> rotateCW
    canvas.dispatch('pointerdown', pointerEvent(1, 50, 50));
    canvas.dispatch('pointerup', pointerEvent(1, 55, 54));
    expect(calls).toEqual(['rotateCW']);

    // Drag right 45px (2 steps), left 25px (1 step), down 22px (1 step), slow release -> no flick
    calls.length = 0;
    canvas.dispatch('pointerdown', pointerEvent(2, 100, 100));
    canvas.dispatch('pointermove', pointerEvent(2, 145, 100));
    canvas.dispatch('pointermove', pointerEvent(2, 120, 100));
    canvas.dispatch('pointermove', pointerEvent(2, 120, 122));
    vi.advanceTimersByTime(300);
    canvas.dispatch('pointerup', pointerEvent(2, 120, 200));
    expect(calls).toEqual(['right', 'right', 'left', 'softDrop']);

    // Fast flick down (>48px in <240ms) -> hardDrop
    calls.length = 0;
    canvas.dispatch('pointerdown', pointerEvent(3, 100, 100));
    vi.advanceTimersByTime(50);
    canvas.dispatch('pointerup', pointerEvent(3, 100, 160));
    expect(calls).toEqual(['hardDrop']);

    unbind();
  });
});
