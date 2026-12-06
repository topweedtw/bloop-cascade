import type { Blob, Board, GameState, PairColors } from '../core';

export const POP_DURATION_MS = 300;

export interface PopAnimation {
  cells: Blob[];
  /** Board snapshot taken before the popped cells were cleared and gravity applied. */
  board: Board;
  startedAt: number;
  chain: number;
  scoreGained: number;
}

export interface BoardRenderer {
  /** Horizontal span of the rendered board canvas in grid cells (e.g. WIDTH for 2D, BOARD_WIDTH for 3D with frame). */
  readonly cellUnits: number;
  dispose?(): void;
  resize(): void;
  draw(state: GameState, animation: PopAnimation | null, now: number): void;
  drawNextPanel(canvas: HTMLCanvasElement, nextPair: PairColors | undefined, nextNextPair: PairColors | undefined): void;
}
