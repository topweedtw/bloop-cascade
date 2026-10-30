import { describe, expect, it } from 'vitest';
import { HEIGHT, WIDTH, type Board } from '../src/core';
import { cellIndex, cellToWorld, forEachBridge } from '../src/ui/three-layout';

const empty = (): Board => Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => null));

describe('three layout helpers', () => {
  it('maps cells to centred world coordinates', () => {
    expect(cellToWorld(0, 1)).toEqual({ x: -2.5, y: 5.5 });
    expect(cellToWorld(5, 12)).toEqual({ x: 2.5, y: -5.5 });
  });

  it('lists same-colour orthogonal bridges, ignoring hidden row, garbage and skipped cells', () => {
    const board = empty();
    board[0]![0] = 1; board[1]![0] = 1; // hidden row never bridges
    board[12]![0] = 2; board[12]![1] = 2; board[11]![1] = 2;
    board[12]![2] = 'garbage'; board[12]![3] = 'garbage';
    const found: string[] = [];
    forEachBridge(board, null, (x, y, dx, dy, c) => found.push(`${x},${y},${dx},${dy},${c}`));
    expect(found.sort()).toEqual(['0,12,1,0,2', '1,11,0,1,2']);

    const skip = new Uint8Array(HEIGHT * WIDTH);
    skip[cellIndex(1, 11)] = 1;
    const rest: string[] = [];
    forEachBridge(board, skip, (x, y) => rest.push(`${x},${y}`));
    expect(rest).toEqual(['0,12']);
  });
});
