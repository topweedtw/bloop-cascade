import type { GameState } from '../core';
import type { Mode } from './cpu-driver';

export interface SideHudSnapshot {
  score: number;
  chain: number;
  maxChain: number;
  phase: GameState['phase'] | undefined;
  pending: number;
  queue: number[];
}

export interface HudDiff {
  hudChanged: boolean;
  previewChanged: boolean;
}

export function createHudSnapshot(): SideHudSnapshot {
  return { score: -1, chain: -1, maxChain: -1, phase: undefined, pending: -1, queue: [] };
}

/**
 * Compares HUD fields and preview queue without allocating on steady-state frames.
 * Mutates `shown` in place when anything changes so callers only update DOM/canvases on real diffs.
 */
export function diffSideHud(
  shown: SideHudSnapshot,
  game: Pick<GameState, 'score' | 'chain' | 'maxChain' | 'phase' | 'pendingGarbage' | 'nextQueue'>,
  force: boolean,
): HudDiff {
  const queue = game.nextQueue;
  let queueChanged = queue.length * 2 !== shown.queue.length;
  if (!queueChanged) {
    for (let i = 0; i < queue.length; i++) {
      const pair = queue[i]!;
      if (pair.pivot !== shown.queue[i * 2] || pair.child !== shown.queue[i * 2 + 1]) {
        queueChanged = true;
        break;
      }
    }
  }
  const fieldsChanged =
    game.score !== shown.score ||
    game.chain !== shown.chain ||
    game.maxChain !== shown.maxChain ||
    game.phase !== shown.phase ||
    game.pendingGarbage !== shown.pending;
  if (!force && !fieldsChanged && !queueChanged) {
    return { hudChanged: false, previewChanged: false };
  }
  shown.score = game.score;
  shown.chain = game.chain;
  shown.maxChain = game.maxChain;
  shown.phase = game.phase;
  shown.pending = game.pendingGarbage;
  const previewChanged = force || queueChanged;
  if (previewChanged) {
    shown.queue.length = queue.length * 2;
    for (let i = 0; i < queue.length; i++) {
      const pair = queue[i]!;
      shown.queue[i * 2] = pair.pivot;
      shown.queue[i * 2 + 1] = pair.child;
    }
  }
  return { hudChanged: true, previewChanged };
}

export function shouldSaveHighScore(mode: Mode, score: number, currentHigh: number): boolean {
  return mode === 'endless' && score > currentHigh;
}
