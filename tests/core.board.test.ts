import { describe, expect, it } from 'vitest';
import { applyGravity, clearGroups, cloneBoard, createBoard, findGroups, HEIGHT, isEmpty, WIDTH, type Board } from '../src/core';
function put(board: Board, cells: number[][], color = 0): Board { for (const [x, y] of cells) board[y!]![x!] = color; return board; }
describe('board', () => {
  it('has six columns, twelve visible rows and one hidden row with independent arrays', () => {
    const board = createBoard(); expect(board).toHaveLength(13); expect(board.every(row => row.length === 6 && row.every(c => c === null))).toBe(true);
    board[0]![0] = 1; expect(board[1]![0]).toBeNull(); expect([WIDTH, HEIGHT]).toEqual([6, 13]);
  });
  it('clones every row', () => { const board = createBoard(); const copy = cloneBoard(board); copy[12]![0] = 0; expect(board[12]![0]).toBeNull(); });
  it.each([[-1, 1], [6, 1], [0, -1], [0, 13]])('rejects out of bounds %i,%i', (x, y) => expect(isEmpty(createBoard(), x, y)).toBe(false));
  it('treats blobs and garbage as occupied', () => { const b = createBoard(); b[1]![0] = 0; b[1]![1] = 'garbage'; expect(isEmpty(b, 0, 1)).toBe(false); expect(isEmpty(b, 1, 1)).toBe(false); expect(isEmpty(b, 2, 1)).toBe(true); });
  it('finds branching orthogonal groups', () => { const b = put(createBoard(), [[2, 10], [1, 11], [2, 11], [3, 11], [2, 12]]); expect(findGroups(b)).toEqual([{ color: 0, cells: expect.arrayContaining([{ x: 2, y: 10 }, { x: 2, y: 12 }]) }]); expect(findGroups(b)[0]!.cells).toHaveLength(5); });
  it('does not pop three or connect diagonally', () => { const b = put(createBoard(), [[0, 12], [1, 12], [2, 12], [3, 11]]); expect(findGroups(b)).toEqual([]); });
  it('does not connect through the hidden row', () => { const b = put(createBoard(), [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1]]); expect(findGroups(b)).toEqual([]); });
  it('does not include a hidden blob in a visible pop', () => { const b = put(createBoard(), [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]); const groups = findGroups(b); expect(groups[0]!.cells).toHaveLength(4); expect(clearGroups(b, groups)[0]![0]).toBe(0); });
  it('clears adjacent garbage including hidden garbage, without cascading through garbage', () => {
    const b = put(createBoard(), [[0, 1], [1, 1], [2, 1], [3, 1]]); b[0]![0] = 'garbage'; b[2]![1] = 'garbage'; b[3]![1] = 'garbage'; b[2]![4] = 'garbage';
    const result = clearGroups(b, findGroups(b)); expect(result[0]![0]).toBeNull(); expect(result[2]![1]).toBeNull(); expect(result[3]![1]).toBe('garbage'); expect(result[2]![4]).toBe('garbage'); expect(b[1]![0]).toBe(0);
  });
  it('settles all columns stably including hidden blobs and garbage', () => {
    const b = createBoard(); b[0]![0] = 2; b[5]![0] = 'garbage'; b[10]![0] = 1; b[1]![5] = 0;
    const result = applyGravity(b); expect(result.slice(10).map(row => row[0])).toEqual([2, 'garbage', 1]); expect(result[12]![5]).toBe(0); expect(result.slice(0, 10).every(row => row[0] === null)).toBe(true); expect(b[0]![0]).toBe(2); expect(applyGravity(result)).toEqual(result);
  });
  it('finds separate same-color groups and different colors independently', () => { const b = createBoard(); for (let y = 9; y <= 12; y++) { b[y]![0] = 0; b[y]![2] = 0; b[y]![4] = 1; } expect(findGroups(b).map(g => g.color)).toEqual([0, 0, 1]); });
});
