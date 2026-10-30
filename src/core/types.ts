/** Coordinates: x=0..5 left to right; y=0 hidden, y=1..12 visible, downwards.
 * Boards and game transitions are immutable. The seeded RNG is explicitly mutable;
 * engine transitions clone it before drawing, preserving previous game states.
 */
export const WIDTH = 6;
export const VISIBLE_ROWS = 12;
export const HEIGHT = VISIBLE_ROWS + 1;
export const SPAWN_X = 2;
export const SPAWN_Y = 1;
export type Color = number;
export type Cell = null | Color | 'garbage';
export type Board = Cell[][];
export type Orientation = 'up' | 'right' | 'down' | 'left';
export interface Position { x: number; y: number }
export interface PairColors { pivot: Color; child: Color }
export interface Pair extends Position { colors: PairColors; orientation: Orientation; quickTurn: boolean }
export interface Blob extends Position { color: Color }
export interface Group { color: Color; cells: Position[] }
export interface ResolveEvent { popped: Blob[]; chain: number; scoreGained: number; groups: Group[]; colors: number }
export type Phase = 'falling' | 'resolving' | 'gameover';
export type Action = 'moveLeft' | 'moveRight' | 'rotateCW' | 'rotateCCW' | 'softDrop' | 'hardDrop' | 'tick';
export interface GameState {
  board: Board;
  currentPair: Pair | null;
  nextQueue: PairColors[];
  rng: import('./rng').SeededRng;
  colors: number;
  score: number;
  chain: number;
  maxChain: number;
  phase: Phase;
  pendingGarbage: number;
}
export interface ResolveResult { state: GameState; events: ResolveEvent[] }
