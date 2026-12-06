// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { WIDTH, type Board, type Pair } from '../src/core';
import { POP_DURATION_MS } from '../src/ui/renderer-types';
import { BOARD_WIDTH, FRAME_MARGIN, cameraDistance, childDX, childDY, enumerateBridges, ghostDrop, worldX, worldY } from '../src/ui/three/layout';

const uiSources = {
  ...import.meta.glob<string>('../src/main.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../src/ui/**/*.ts', { query: '?raw', import: 'default', eager: true }),
};
function empty(): Board { return Array.from({ length: 13 }, () => Array(6).fill(null)); }
function pair(orientation: Pair['orientation'], x = 2, y = 1): Pair {
  return { x, y, orientation, colors: { pivot: 0, child: 1 }, quickTurn: false };
}
describe('renderer layout', () => {
  it('centers visible cells and keeps the input pitch', () => {
    expect(worldX(0)).toBe(-2.5); expect(worldX(5)).toBe(2.5);
    expect(worldY(1)).toBe(5.5); expect(worldY(12)).toBe(-5.5);
    expect(BOARD_WIDTH).toBe(6.84); expect(FRAME_MARGIN).toBe(0.42);
  });
  it('fits both camera dimensions', () => {
    const d = cameraDistance(6.84, 12.84, 0.5);
    const height = 2 * d * Math.tan(22 * Math.PI / 360);
    expect(height).toBeGreaterThanOrEqual(12.84);
    expect(height * 0.5).toBeCloseTo(6.84);
  });
  it('lands each orientation without changing its input', () => {
    const board = empty();
    for (const orientation of ['up', 'right', 'down', 'left'] as const) {
      const p = pair(orientation);
      expect(ghostDrop(board, p)).toBe(orientation === 'down' ? 10 : 11);
      expect(p.y).toBe(1);
    }
    expect(childDX(pair('left'))).toBe(-1); expect(childDY(pair('up'))).toBe(-1);
    expect(board.flat().every(cell => cell === null)).toBe(true);
  });
  it('stops when either half encounters a stack or garbage', () => {
    const board = empty(); board[8]![3] = 'garbage'; board[11]![2] = 0;
    expect(ghostDrop(board, pair('right'))).toBe(6);
    expect(ghostDrop(board, pair('up'))).toBe(9);
    expect(ghostDrop(board, pair('up', 0, 0))).toBe(12);
    expect(ghostDrop(board, pair('left', 0))).toBe(0);
  });
  it('enumerates visible same-color edges once, excluding garbage', () => {
    const board = empty(); board[0]![0] = 0; board[1]![0] = 0; board[1]![1] = 0; board[2]![0] = 0;
    board[2]![1] = 1; board[3]![0] = 'garbage'; board[3]![1] = 'garbage';
    const out = new Float32Array(524);
    expect(enumerateBridges(board, out)).toBe(2);
    expect(Array.from(out.slice(0, 8))).toEqual([0, 1, 0, 0, 0, 1, 0, 1]);
  });
  it('fits every edge of a full board in the reusable buffer', () => {
    const board = empty(); for (let y = 1; y <= 12; y++) board[y]!.fill(4);
    expect(enumerateBridges(board, new Float32Array(524))).toBe(126);
  });
  it('derives BOARD_WIDTH from core WIDTH and keeps shared constants single-sourced in UI', () => {
    expect(BOARD_WIDTH).toBeCloseTo(WIDTH + 2 * FRAME_MARGIN, 10);
    expect(POP_DURATION_MS).toBe(300);
    const violations: string[] = [];
    for (const [file, src] of Object.entries(uiSources)) {
      if (/\b6\.84\b/.test(src)) {
        violations.push(`${file}: hardcodes 6.84 — import BOARD_WIDTH from src/ui/three/layout.ts or read renderer.cellUnits instead.`);
      }
      if (/0x6d2b79f5/i.test(src)) {
        violations.push(`${file}: duplicates Mulberry32 PRNG — import createRng from src/core instead.`);
      }
      if (!file.endsWith('renderer-types.ts') && /\b(?:POP_MS|POP_DURATION_MS)\s*=/.test(src)) {
        violations.push(`${file}: duplicates pop duration constant — import POP_DURATION_MS from src/ui/renderer-types.ts instead.`);
      }
    }
    expect(violations).toEqual([]);
  });
});
