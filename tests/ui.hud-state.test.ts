import { afterEach, describe, expect, it } from 'vitest';
import { createGame } from '../src/core';
import { createHudSnapshot, diffSideHud, shouldSaveHighScore } from '../src/ui/hud-state';
import { loadHighScore, saveHighScore } from '../src/ui/storage';

describe('diffSideHud', () => {
  it('updates both HUD and preview on the first call, then skips unchanged frames', () => {
    const shown = createHudSnapshot();
    const game = createGame({ seed: 1 });
    expect(diffSideHud(shown, game, false)).toEqual({ hudChanged: true, previewChanged: true });
    expect(diffSideHud(shown, game, false)).toEqual({ hudChanged: false, previewChanged: false });
  });

  it('does not redraw previews when only score, chain, phase, or pendingGarbage changes', () => {
    const shown = createHudSnapshot();
    const game = createGame({ seed: 2 });
    diffSideHud(shown, game, false);

    expect(diffSideHud(shown, { ...game, score: 40 }, false)).toEqual({ hudChanged: true, previewChanged: false });
    expect(diffSideHud(shown, { ...game, score: 40, chain: 2, maxChain: 2 }, false)).toEqual({ hudChanged: true, previewChanged: false });
    expect(diffSideHud(shown, { ...game, score: 40, chain: 2, maxChain: 2, phase: 'resolving' }, false)).toEqual({ hudChanged: true, previewChanged: false });
    expect(diffSideHud(shown, { ...game, score: 40, chain: 2, maxChain: 2, phase: 'resolving', pendingGarbage: 6 }, false)).toEqual({ hudChanged: true, previewChanged: false });
  });

  it('redraws previews when the nextQueue changes and skips subsequent identical frames', () => {
    const shown = createHudSnapshot();
    const game = createGame({ seed: 3 });
    diffSideHud(shown, game, false);

    const nextQueue = [
      game.nextQueue[1]!,
      { pivot: (game.nextQueue[0]!.pivot + 1) % 4, child: game.nextQueue[0]!.child },
    ];
    expect(diffSideHud(shown, { ...game, nextQueue }, false)).toEqual({ hudChanged: true, previewChanged: true });
    expect(diffSideHud(shown, { ...game, nextQueue }, false)).toEqual({ hudChanged: false, previewChanged: false });
  });

  it('always forces both HUD and preview updates when force is true', () => {
    const shown = createHudSnapshot();
    const game = createGame({ seed: 4 });
    diffSideHud(shown, game, false);
    expect(diffSideHud(shown, game, true)).toEqual({ hudChanged: true, previewChanged: true });
  });
});

describe('shouldSaveHighScore and storage', () => {
  const originalStorage = globalThis.localStorage;

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', { value: originalStorage, configurable: true, writable: true });
  });

  it('only saves high scores in endless mode when strictly higher', () => {
    expect(shouldSaveHighScore('endless', 100, 0)).toBe(true);
    expect(shouldSaveHighScore('endless', 100, 100)).toBe(false);
    expect(shouldSaveHighScore('endless', 50, 100)).toBe(false);
    expect(shouldSaveHighScore('battle', 500, 0)).toBe(false);
  });

  it('persists the maximum score and tolerates unavailable localStorage', () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
      },
    });
    expect(loadHighScore()).toBe(0);
    expect(saveHighScore(120)).toBe(120);
    expect(loadHighScore()).toBe(120);
    expect(saveHighScore(80)).toBe(120);

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: () => { throw new Error('blocked'); },
        setItem: () => { throw new Error('blocked'); },
      },
    });
    expect(loadHighScore()).toBe(0);
    expect(saveHighScore(250)).toBe(250);
  });
});
