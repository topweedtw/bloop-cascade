import { afterEach, describe, expect, it } from 'vitest';
import { createBoard, createGame, stepResolve, type GameState } from '../src/core';
import { CanvasRenderer } from '../src/ui/renderer';

interface EllipseCall {
  /** Centre and radii in canvas pixels after applying translate/scale. */
  x: number;
  y: number;
  rx: number;
  ry: number;
}

interface MockCanvasBundle {
  canvas: HTMLCanvasElement;
  ellipses: EllipseCall[];
  fillTexts: string[];
}

/** Minimal 2D context that records ellipses (blob bodies, highlights, eyes) in canvas pixel space. */
function makeMockCanvas(rectWidth: number, rectHeight: number): MockCanvasBundle {
  const ellipses: EllipseCall[] = [];
  const fillTexts: string[] = [];
  let tx = 0;
  let ty = 0;
  let scale = 1;
  const stack: { tx: number; ty: number; scale: number }[] = [];
  const noop = (): void => {};
  const ctx = {
    fillStyle: '' as unknown,
    strokeStyle: '' as unknown,
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    shadowColor: '',
    shadowBlur: 0,
    save() { stack.push({ tx, ty, scale }); },
    restore() { ({ tx, ty, scale } = stack.pop() ?? { tx: 0, ty: 0, scale: 1 }); },
    setTransform() { tx = 0; ty = 0; scale = 1; },
    translate(dx: number, dy: number) { tx += dx * scale; ty += dy * scale; },
    scale(k: number) { scale *= k; },
    createRadialGradient: () => ({ addColorStop: noop }),
    ellipse(x: number, y: number, rx: number, ry: number) {
      ellipses.push({ x: tx + x * scale, y: ty + y * scale, rx: rx * scale, ry: ry * scale });
    },
    fillText(text: string) { fillTexts.push(text); },
    clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop, arc: noop, roundRect: noop,
  };
  const canvas = {
    width: 1,
    height: 1,
    getBoundingClientRect: () => ({ width: rectWidth, height: rectHeight }),
    getContext: (kind: string) => (kind === '2d' ? ctx : null),
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, ellipses, fillTexts };
}

/** Blob bodies are the only ellipses whose radii ratio is 0.92 (highlights and eyes differ). */
const bodies = (calls: EllipseCall[]): EllipseCall[] => calls.filter(call => Math.abs(call.rx / call.ry - 0.92) < 1e-9);

function installWindow(dpr: number): void {
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: { devicePixelRatio: dpr } });
}

describe('CanvasRenderer', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
  });

  it('renders the pre-clear board snapshot during pop animations instead of post-gravity state.board', () => {
    installWindow(1);
    const mock = makeMockCanvas(120, 240); // cell = 20px, offsetX = 0, offsetY = 0
    const renderer = new CanvasRenderer(mock.canvas);
    renderer.resize();

    const before = createBoard();
    for (let y = 9; y <= 12; y++) before[y]![0] = 0; // popped group in column 0
    before[8]![0] = 1; // sits at y=8 before gravity, falls to y=12 after stepResolve

    const resolving: GameState = { ...createGame({ seed: 1 }), board: before, currentPair: null, phase: 'resolving' };
    const resolved = stepResolve(resolving);
    const event = resolved.events[0]!;
    // Sanity check: post-gravity state.board moved blob color 1 from y=8 to y=12.
    expect(resolved.state.board[12]![0]).toBe(1);
    expect(resolved.state.board[8]![0]).toBeNull();

    renderer.draw(
      resolved.state,
      { cells: event.popped, board: before, startedAt: 0, chain: event.chain, scoreGained: event.scoreGained },
      30,
    );

    // 1 non-popped survivor at y=8 + 4 popped cells at y=9..12 = 5 drawn blobs total.
    const drawn = bodies(mock.ellipses);
    expect(drawn).toHaveLength(5);
    const cellRow = (cy: number): number => Math.floor(cy / 20) + 1;
    // The non-popped blob must be drawn at its pre-gravity row y=8, not at y=12 where gravity moved it.
    expect(cellRow(drawn[0]!.y)).toBe(8);
    expect(drawn.slice(1).map(call => cellRow(call.y)).sort((a, b) => a - b)).toEqual([9, 10, 11, 12]);
    // Popped blobs grow while fading out.
    expect(drawn[1]!.ry).toBeGreaterThan(drawn[0]!.ry);
    renderer.dispose();
  });

  it('draws the chain text during a pop animation that chained', () => {
    installWindow(1);
    const mock = makeMockCanvas(120, 240);
    const renderer = new CanvasRenderer(mock.canvas);
    renderer.resize();
    const before = createBoard();
    const state: GameState = { ...createGame({ seed: 1 }), board: createBoard(), currentPair: null, phase: 'resolving' };
    renderer.draw(state, { cells: [], board: before, startedAt: 0, chain: 2, scoreGained: 320 }, 100);
    expect(mock.fillTexts).toEqual(['2 連鎖! +320']);
    renderer.dispose();
  });

  it('resizes to integer device pixels and draws both next and next-next pairs', () => {
    installWindow(2);
    const boardMock = makeMockCanvas(120.4, 240.6);
    const nextMock = makeMockCanvas(70.2, 100.4);
    const renderer = new CanvasRenderer(boardMock.canvas);
    renderer.resize();
    expect(boardMock.canvas.width).toBe(241);
    expect(boardMock.canvas.height).toBe(481);

    renderer.drawNextPanel(nextMock.canvas, { pivot: 0, child: 1 }, { pivot: 2, child: 3 });
    expect(nextMock.canvas.width).toBe(140);
    expect(nextMock.canvas.height).toBe(201);
    const drawn = bodies(nextMock.ellipses);
    expect(drawn).toHaveLength(4);
    // Next pair (first two blobs) is larger than the next-next pair (last two).
    expect(drawn[0]!.ry).toBeGreaterThan(drawn[2]!.ry);
    renderer.dispose();
  });
});
