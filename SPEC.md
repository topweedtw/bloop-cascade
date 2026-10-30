# Bloop Cascade（啵啵連鎖） — Phase 1 Spec

Original falling-blob chain puzzle game. Recreates generic gameplay rules only.
NEVER use the names "Puyo", "Puyo Puyo", "Sega", "Compile", or any of their characters, art, sounds or terminology
in code, comments, UI text or assets. Use "blob" for pieces and "garbage" for nuisance blocks.

## Stack
Vite 6 + TypeScript (strict, noUncheckedIndexedAccess, noUnusedLocals/Parameters) + vitest. Single-file build via vite-plugin-singlefile.
`src/core/` is pure, deterministic logic: NO DOM, NO window, NO Math.random (use the seeded RNG in core), NO timers.
UI lives in `src/ui/` + `src/main.ts` + `index.html` + `src/style.css`.

## Core rules (`src/core/`)
- Board: 6 columns x 12 visible rows, plus 1 hidden row above (row index convention is up to the implementer but must be documented in `src/core/types.ts`). Spawn column 2 (0-based), pivot at the top visible row, child spawns above pivot.
- Colors: 4 colors by default (configurable 3–5). Cell types: empty, color blob (0..n-1), garbage.
- Falling pair: pivot + child. Child orientation: up/right/down/left. Rotate CW/CCW.
  - Wall kick: if rotated position is blocked by wall/blob, try shifting the pair 1 column away from the obstacle; if child goes down into floor/blob, push pair up 1 row.
  - Quick turn (180° flip) when both sides are blocked in a 1-wide column: two consecutive rotate presses within the same lock window flip it (implement as: if rotate fails after kicks and the pair is vertical, a second rotate attempt flips 180°; track with a flag).
- Move left/right, soft drop (1 row, award 1 point per row), hard drop optional (instant drop to rest).
- Gravity tick: pair falls 1 row per tick; when it cannot fall it locks. On lock, each of the two blobs falls independently to rest (split).
- Resolve: find 4+ orthogonally connected same-color groups (only within the 12 visible rows; hidden row does not pop). Pop them; adjacent garbage cells to any popped blob are also cleared. Apply gravity. Repeat while groups exist; each iteration is one chain step.
- Scoring per chain step (standard falling-blob formula):
  score += (10 * blobsCleared) * clamp(chainPower + colorBonus + groupBonus, 1, 999)
  - chainPower: [0, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 480, 512] (chain 1..19+; cap at last)
  - colorBonus by number of distinct colors cleared in the step: [0, 3, 6, 12, 24]
  - groupBonus per group size: 4→0, 5→2, 6→3, 7→4, 8→5, 9→6, 10→7, 11+→10 (summed over groups)
- Game over: when a new pair cannot spawn because the spawn cell (column 2, top visible row) is occupied.
- Garbage interface (Phase 2 will use it): `garbage.ts` exporting
  - `computeGarbage(score: number, targetPoint = 70): { count: number; leftover: number }`
  - `dropGarbage(board, count, rng): Board` — fills rows from the top across columns, max 30 per drop, deterministic with seeded rng.
  - Engine state carries `pendingGarbage: number` and an API to queue it; Phase 1 just never queues any.
- Seeded RNG (mulberry32 or similar) + piece queue that always exposes the next 2 pairs (for preview).
- Engine API (state-machine, step-based so the UI can animate):
  - `createGame(options?: { seed?: number; colors?: number }) : GameState`
  - Actions: `moveLeft`, `moveRight`, `rotateCW`, `rotateCCW`, `softDrop`, `hardDrop`, `tick` (gravity)
  - Phases: `"falling" | "resolving" | "gameover"`; while resolving, `stepResolve(state)` advances exactly one chain step and returns events (`{ popped: Array<{x,y,color}>, chain, scoreGained, groups, colors }`) so the UI can animate pops then gravity.
  - Everything immutable-ish or clearly documented mutations; UI must be able to read board, current pair, next queue, score, chain, maxChain, phase.

## Tests (`tests/`)
vitest unit tests covering: spawn, movement walls, rotation + wall kicks + floor kick + quick turn, lock & split fall, 4-connect pop (and 3 not popping), hidden row not popping, garbage cleared next to pops, gravity, multi-step chain with exact score, color & group bonus, chain counting / maxChain, game over, RNG determinism, garbage computeGarbage/dropGarbage.

## UI (Phase 1)
Mobile-first portrait. Canvas board with original blob art (rounded gradient blobs with eyes drawn in Canvas; joined blobs visually connect). Pop + chain animations ("2 連鎖!" popups), next/next-next preview, score HUD, pause/restart, game over screen with restart, high score in localStorage.
Touch: tap = rotate CW, swipe left/right = move (one column per ~30px drag), swipe down = soft drop, fast flick down = hard drop; plus on-screen buttons (← ↻ ↺ → ↓). Keyboard: ←/→ move, ↓ soft drop, Space/↑ hard drop, Z/X rotate, P/Esc pause, R restart.
Gravity speeds up slowly with time/score (endless mode).
