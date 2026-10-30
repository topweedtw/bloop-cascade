import type { Blob, Board, GameState, PairColors } from '../core';

export interface PopAnimation {
  cells: Blob[];
  /** Board snapshot taken before the popped cells were cleared and gravity applied. */
  board: Board;
  startedAt: number;
  chain: number;
  scoreGained: number;
}

export interface BoardRenderer {
  dispose?(): void;
  resize(): void;
  draw(state: GameState, animation: PopAnimation | null, now: number): void;
  drawNextPanel(canvas: HTMLCanvasElement, nextPair: PairColors | undefined, nextNextPair: PairColors | undefined): void;
}
