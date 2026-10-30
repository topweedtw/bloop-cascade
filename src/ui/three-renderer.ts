// Placeholder: the previous three.js renderer was removed so it can be reimplemented from scratch.
// Until then the game always uses the 2D CanvasRenderer fallback.
import type { BoardRenderer, PopAnimation } from './renderer-types';
import type { GameState, PairColors } from '../core';

export function isWebGLAvailable(): boolean {
  return false;
}

export class ThreeRenderer implements BoardRenderer {
  constructor(_canvas: HTMLCanvasElement) {
    throw new Error('ThreeRenderer not implemented');
  }
  resize(): void {}
  draw(_state: GameState, _animation: PopAnimation | null, _now: number): void {}
  drawNextPanel(_canvas: HTMLCanvasElement, _next: PairColors | undefined, _nextNext: PairColors | undefined): void {}
}
