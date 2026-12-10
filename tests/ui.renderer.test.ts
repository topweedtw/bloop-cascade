import { afterEach, describe, expect, it } from 'vitest';
import { createBoard, createGame, stepResolve, type GameState } from '../src/core';
import { clearSpriteCache } from '../src/ui/jewel-sprites';
import { CanvasRenderer } from '../src/ui/renderer';

interface DrawImageCall {
  sprite: HTMLCanvasElement;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  alpha: number;
}

interface FillRectCall {
  x: number;
  y: number;
  w: number;
  h: number;
  fillStyle: string;
  alpha: number;
}

interface FillTextCall {
  text: string;
  x: number;
  y: number;
  alpha: number;
}

interface MockCanvasBundle {
  canvas: HTMLCanvasElement;
  drawImages: DrawImageCall[];
  fillRects: FillRectCall[];
  fillTexts: FillTextCall[];
}

function makeMockCanvas(rectWidth: number, rectHeight: number): MockCanvasBundle {
  const drawImages: DrawImageCall[] = [];
  const fillRects: FillRectCall[] = [];
  const fillTexts: FillTextCall[] = [];
  const stack: number[] = [];
  const ctx = {
    fillStyle: '#000000',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? 1; },
    setTransform() {},
    clearRect() {},
    measureText(text: string) { return { width: text.length * 8 }; },
    fillRect(x: number, y: number, w: number, h: number) {
      fillRects.push({ x, y, w, h, fillStyle: String(this.fillStyle), alpha: this.globalAlpha });
    },
    drawImage(
      sprite: HTMLCanvasElement,
      _sx: number,
      _sy: number,
      _sw: number,
      _sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ) {
      drawImages.push({ sprite, dx, dy, dw, dh, alpha: this.globalAlpha });
    },
    fillText(text: string, x: number, y: number) {
      fillTexts.push({ text, x, y, alpha: this.globalAlpha });
    },
  };
  const canvas = {
    width: 1,
    height: 1,
    getBoundingClientRect: () => ({ width: rectWidth, height: rectHeight }),
    getContext: (kind: string) => (kind === '2d' ? ctx : null),
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, drawImages, fillRects, fillTexts };
}

function installDomMocks(options: { dpr?: number; reducedMotion?: boolean } = {}) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql = {
    matches: options.reducedMotion ?? false,
    addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => { listeners.add(fn); },
    removeEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => { listeners.delete(fn); },
  };
  const createdSprites: MockCanvasBundle[] = [];
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: {
      devicePixelRatio: options.dpr ?? 1,
      matchMedia: () => mql,
    },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      createElement: () => {
        const sprite = makeMockCanvas(16, 16);
        createdSprites.push(sprite);
        return sprite.canvas;
      },
    },
  });
  return {
    mql,
    listeners,
    createdSprites,
    setReducedMotion(matches: boolean) {
      mql.matches = matches;
      for (const fn of listeners) fn({ matches } as MediaQueryListEvent);
    },
  };
}

describe('CanvasRenderer', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  afterEach(() => {
    clearSpriteCache();
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true, writable: true });
  });

  it('renders the pre-clear board snapshot during pop animations instead of post-gravity state.board', () => {
    installDomMocks({ dpr: 1, reducedMotion: false });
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

    // 1 non-popped survivor at y=8 + 4 popped cells at y=9..12 = 5 drawn jewels total.
    expect(mock.drawImages).toHaveLength(5);
    const cellRow = (dy: number): number => Math.floor(dy / 20) + 1;
    // The non-popped blob must be drawn at its pre-gravity row y=8, not overlapping y=12.
    expect(cellRow(mock.drawImages[0]!.dy)).toBe(8);
    expect(mock.drawImages.slice(1).map(call => cellRow(call.dy))).toEqual([9, 10, 11, 12]);
    renderer.dispose();
  });

  it('skips stars, shrink, and text rise under prefers-reduced-motion and cleans up listener on dispose', () => {
    const dom = installDomMocks({ dpr: 1, reducedMotion: false });
    const mock = makeMockCanvas(120, 240);
    const renderer = new CanvasRenderer(mock.canvas);
    renderer.resize();
    expect(dom.listeners.size).toBe(1);

    const before = createBoard();
    for (let x = 0; x < 4; x++) before[12]![x] = 0;
    const state: GameState = { ...createGame({ seed: 1 }), board: createBoard(), currentPair: null, phase: 'resolving' };
    const animation = {
      cells: [0, 1, 2, 3].map(x => ({ x, y: 12, color: 0 })),
      board: before,
      startedAt: 0,
      chain: 2,
      scoreGained: 320,
    };

    // Default motion at t=180ms (progress 0.6): draws 4*6=24 star rects, shrunk jewels, raised chain text.
    renderer.draw(state, animation, 180);
    const defaultRects = mock.fillRects.length;
    const defaultSize = mock.drawImages[0]!.dw;
    const defaultTextY = mock.fillTexts.at(-1)!.y;
    expect(defaultSize).toBeLessThan(18);

    // Switch live to reduced motion at the exact same timestamp.
    dom.setReducedMotion(true);
    mock.fillRects.length = 0;
    mock.drawImages.length = 0;
    mock.fillTexts.length = 0;
    renderer.draw(state, animation, 180);

    // 24 star rects are omitted, jewels stay full size (18px) and fade to alpha 0.4, text does not rise.
    expect(defaultRects - mock.fillRects.length).toBe(24);
    expect(mock.drawImages[0]!.dw).toBe(18);
    expect(mock.drawImages[0]!.alpha).toBeCloseTo(0.4, 5);
    expect(mock.fillTexts.at(-1)!.y).toBeGreaterThan(defaultTextY);

    renderer.dispose();
    expect(dom.listeners.size).toBe(0);
  });

  it('resizes to integer device pixels and draws both next and next-next pairs', () => {
    installDomMocks({ dpr: 2, reducedMotion: false });
    const boardMock = makeMockCanvas(120.4, 240.6);
    const nextMock = makeMockCanvas(70.2, 100.4);
    const renderer = new CanvasRenderer(boardMock.canvas);
    renderer.resize();
    expect(boardMock.canvas.width).toBe(241);
    expect(boardMock.canvas.height).toBe(481);

    renderer.drawNextPanel(nextMock.canvas, { pivot: 0, child: 1 }, { pivot: 2, child: 3 });
    expect(nextMock.canvas.width).toBe(140);
    expect(nextMock.canvas.height).toBe(201);
    expect(nextMock.drawImages).toHaveLength(4);
    renderer.dispose();
  });
});
