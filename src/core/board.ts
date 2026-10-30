import { HEIGHT, WIDTH, type Board, type Group, type Position } from './types';
export function createBoard(): Board { return Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => null)); }
export function cloneBoard(board: Board): Board { return board.map(row => [...row]); }
export function isEmpty(board: Board, x: number, y: number): boolean {
  return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && board[y]?.[x] === null;
}
export function applyGravity(board: Board): Board {
  const result = createBoard();
  for (let x = 0; x < WIDTH; x++) {
    let target = HEIGHT - 1;
    for (let y = HEIGHT - 1; y >= 0; y--) {
      const cell = board[y]![x]!;
      if (cell !== null) result[target--]![x] = cell;
    }
  }
  return result;
}
export function neighbors({ x, y }: Position): Position[] {
  return [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 }, { x, y: y + 1 }]
    .filter(p => p.x >= 0 && p.x < WIDTH && p.y >= 0 && p.y < HEIGHT);
}
/** Hidden cells neither join nor connect visible groups. */
export function findGroups(board: Board): Group[] {
  const seen = new Set<string>();
  const groups: Group[] = [];
  for (let y = 1; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
    const color = board[y]![x];
    const key = `${x},${y}`;
    if (typeof color !== 'number' || seen.has(key)) continue;
    const cells: Position[] = [{ x, y }];
    seen.add(key);
    for (let i = 0; i < cells.length; i++) for (const p of neighbors(cells[i]!)) {
      const id = `${p.x},${p.y}`;
      if (p.y > 0 && !seen.has(id) && board[p.y]![p.x] === color) {
        seen.add(id); cells.push(p);
      }
    }
    if (cells.length >= 4) groups.push({ color, cells });
  }
  return groups;
}
export function clearGroups(board: Board, groups: Group[]): Board {
  const result = cloneBoard(board);
  for (const group of groups) for (const p of group.cells) {
    result[p.y]![p.x] = null;
    for (const n of neighbors(p)) if (board[n.y]![n.x] === 'garbage') result[n.y]![n.x] = null;
  }
  return result;
}
