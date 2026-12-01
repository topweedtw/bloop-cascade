import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindInput, type InputActions } from '../src/ui/input';

class FakeTarget {
  listeners = new Map<string, Set<(event: any) => void>>();
  addEventListener(type: string, listener: (event: any) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: (event: any) => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string, event: object = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function setup(gestures?: boolean) {
  const win = new FakeTarget();
  vi.stubGlobal('window', Object.assign(win, { setTimeout, clearTimeout }));
  const captured = new Set<number>();
  const canvas = Object.assign(new FakeTarget(), {
    setPointerCapture: vi.fn((id: number) => { captured.add(id); }),
    hasPointerCapture: vi.fn((id: number) => captured.has(id)),
    releasePointerCapture: vi.fn((id: number) => { captured.delete(id); }),
  });
  const times: Record<string, number[]> = {};
  const action = (name: string) => vi.fn(() => { (times[name] ??= []).push(performance.now()); });
  const actions: InputActions = {
    left: action('left'), right: action('right'), softDrop: action('down'), hardDrop: action('drop'),
    rotateCW: action('cw'), rotateCCW: action('ccw'), pause: action('pause'), restart: action('restart'), cellSize: () => 40,
  };
  const cleanup = bindInput(canvas as unknown as HTMLCanvasElement, actions, { gestures });
  const key = (type: string, name: string, repeat = false) => win.emit(type, { key: name, code: name, repeat, preventDefault: vi.fn() });
  return { win, canvas, actions, times, cleanup, key };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('keyboard repeat adapter', () => {
  it.each(['ArrowLeft', 'ArrowRight', 'ArrowDown'])('%s fires at 0, 235, 300 and ignores OS repeat', name => {
    const { key, times, cleanup } = setup();
    const action = name === 'ArrowLeft' ? 'left' : name === 'ArrowRight' ? 'right' : 'down';
    key('keydown', name);
    vi.advanceTimersByTime(100);
    key('keydown', name, true);
    vi.advanceTimersByTime(69);
    expect(times[action]).toEqual([0]);
    vi.advanceTimersByTime(65);
    expect(times[action]).toEqual([0]);
    vi.advanceTimersByTime(66);
    expect(times[action]).toEqual([0, 235, 300]);
    key('keyup', name);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(500);
    expect(times[action]).toHaveLength(3);
    cleanup();
  });

  it('keeps left and right independent with a single timer and resets on blur/cleanup', () => {
    const { key, win, times, cleanup } = setup();
    key('keydown', 'ArrowLeft');
    vi.advanceTimersByTime(20);
    key('keydown', 'ArrowRight');
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(280);
    expect(times.left).toEqual([0, 235, 300]);
    expect(times.right).toEqual([20, 255]);
    key('keyup', 'ArrowLeft');
    vi.advanceTimersByTime(20);
    expect(times.right).toEqual([20, 255, 320]);
    win.emit('blur');
    expect(vi.getTimerCount()).toBe(0);
    key('keydown', 'ArrowRight');
    expect(times.right).toEqual([20, 255, 320, 320]);
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
    key('keydown', 'ArrowLeft');
    vi.advanceTimersByTime(500);
    expect(times.left).toHaveLength(3);
    expect(times.right).toHaveLength(4);
  });

  it('ignores non-direction OS repeats', () => {
    const { key, actions, cleanup } = setup();
    for (const name of ['ArrowUp', 'Space', 'z', 'x', 'p', 'Escape', 'r']) key('keydown', name, true);
    for (const name of ['hardDrop', 'rotateCW', 'rotateCCW', 'pause', 'restart'] as const) expect(actions[name]).not.toHaveBeenCalled();
    key('keydown', 'Space');
    expect(actions.hardDrop).toHaveBeenCalledOnce();
    cleanup();
  });
});

it('disabled gestures do not capture pointers or invoke actions', () => {
  const { canvas, times, cleanup } = setup(false);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    canvas.emit(type, { pointerId: 1, clientX: 100, clientY: 100 });
  }
  expect(canvas.setPointerCapture).not.toHaveBeenCalled();
  expect(canvas.hasPointerCapture).not.toHaveBeenCalled();
  expect(times).toEqual({});
  cleanup();
});

it('gestures default to enabled and retain strict flick/tap boundaries and drag threshold', () => {
  const { canvas, actions, cleanup } = setup();
  const pointer = (type: string, x: number, y: number) => canvas.emit(type, { pointerId: 1, clientX: x, clientY: y });
  pointer('pointerdown', 0, 0);
  pointer('pointermove', 19, 0);
  expect(actions.right).not.toHaveBeenCalled();
  pointer('pointermove', 20, 0);
  expect(actions.right).toHaveBeenCalledOnce();
  pointer('pointerup', 20, 0);
  for (const [x, y, dt] of [[12, 0, 0], [0, 12, 0], [0, 48, 0], [0, 49, 240]]) {
    pointer('pointerdown', 0, 0);
    vi.advanceTimersByTime(dt!);
    pointer('pointerup', x!, y!);
  }
  expect(actions.rotateCW).not.toHaveBeenCalled();
  expect(actions.hardDrop).not.toHaveBeenCalled();
  pointer('pointerdown', 0, 0);
  pointer('pointerup', 11, 11);
  expect(actions.rotateCW).toHaveBeenCalledOnce();
  pointer('pointerdown', 0, 0);
  vi.advanceTimersByTime(239);
  pointer('pointerup', 0, 49);
  expect(actions.hardDrop).toHaveBeenCalledOnce();
  cleanup();
});
