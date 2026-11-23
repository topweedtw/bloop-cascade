# Phase 2 UI implementation brief (step 2 of 2)

Implement the UI for Bloop Cascade Phase 2 in the project root according to
`SPEC-PHASE2.md` section 5, and the core APIs that already exist.

Core + 213 tests are already done and passing. Do **not** rewrite core unless a small
bug actually blocks the UI; prefer fixing the UI. Do not deploy, do not commit,
do not use port 5173, do not print secrets.

IP: never use the names Puyo, Puyo Puyo, Sega, Compile, or their terminology
in code, comments, UI text, CSS, or assets. Use blob / garbage / 電腦 / 玩家 / 垃圾.

## Core APIs you should use (already exported from `src/core`)

- `isGrounded`, `lockTick` — call `lockTick` every **33ms** while that side is started,
  not paused, no pop animation, phase `falling`, and `isGrounded(state)`.
  Do **not** use the gravity interval for lock delay. This is required in both modes;
  without it pieces never lock (default delay is 15 ticks).
- `createBattle`, `setSide`, `stepBattleResolve`, `applyOutgoing` (already used inside
  `stepBattleResolve`), `battleWinner`, `planCpuMove`, `nextCpuAction`, `cpuSeed`.
- Always pass an explicit `seed` into `createGame` / `createBattle` (`?seed=` or `randomSeed()`).
  Do not rely on `createBattle()` defaulting the seed to 0.

## Current UI (read first)

- `src/main.ts` — single-board loop, overlays, HUD, input, 3D-or-2D renderer.
- `src/ui/input.ts`, `renderer.ts` (`CanvasRenderer`), `three-renderer.ts`,
  `renderer-types.ts`, `pacing.ts`, `storage.ts`, `style.css`, `index.html`.
- `gravityInterval(playMs)` speeds up in endless mode; vs-CPU must use a **fixed**
  interval equal to the initial endless interval (`gravityInterval(0)`).
- Keep `?seed=`, pause, restart, visibility pause, WebGL context-loss pause + reload,
  high score in localStorage (endless mode; vs mode may keep showing the endless high
  score or hide it — do not record vs scores as the endless high score unless the
  player’s vs score is a reasonable endless-style score; **safer: only update high
  score in 無盡模式**).

## What to build

### Mode select
Replace the single 「開始」 start overlay with two choices:
**無盡模式** and **對戰電腦**. After a mode is chosen, keyboard/touch work as now.
Restart in a mode starts a new game in the **same** mode (new seed unless `?seed=`).
Game-over (and optionally pause) should also offer **返回選單** to go back to mode select.

### Endless mode
Keep the current single-board layout, 3D renderer with 2D fallback, next tray, HUD,
controls, and animations. Only new engine wiring is `lockTick` at 33ms when grounded.

### Vs-CPU mode
- Two boards, labelled **玩家** and **電腦**.
  Portrait (~390×844): CPU board smaller on top, player board larger below, controls
  at the bottom, no horizontal page scroll.
  Desktop (~1440×900): boards side by side, player on the left, CPU on the right.
- Player renderer: existing Three renderer when WebGL works, otherwise 2D.
  CPU renderer: a **second `CanvasRenderer`** (2D only — do not open a second WebGL context).
- Each side has next/next-next preview and an incoming-garbage 預告. Show
  「垃圾 × N」 (or equivalent original wording) when `pendingGarbage > 0`.
  Hide the badge when the count is 0. No franchise names or icons.
- Player input (`bindInput` and on-screen buttons) affects **only** the player side.
- CPU is watch-only:
  - While the CPU side is `falling`, no CPU pop animation, and not paused:
    apply one planned action every ~120ms.
  - Call `planCpuMove(cpuState)` once, then apply the actions in order.
  - **Do not** gravity-tick the CPU while a plan is in progress (the plan assumes
    the pair stays on its current row; the plan ends with `hardDrop`).
  - If a mid-plan `act()` returns the same state (move failed), discard the plan
    and re-plan from the current state.
  - Do not plan every frame; planning can take tens of milliseconds.
- Independent resolve: when one side locks, run `stepBattleResolve` for that side
  (this queues outgoing garbage onto the opponent as 預告). Animate pops per side
  the same 300ms way as today. The other side may keep playing.
- Vs gravity for the **player** is fixed (`gravityInterval(0)`). CPU does not need
  gravity ticks if it only hard-drops from plans.
- Game-over overlay: **勝利** / **敗北** / **平手** (from `battle.winner` relative
  to the player: player→勝利, cpu→敗北, draw→平手), plus both scores, **再玩一次**,
  and **返回選單**. Decide game over when `battle.winner` is non-null.
- Pause / visibility / context-loss pauses the whole match.

### CSS
Extend `src/style.css`. Add a mode hook (e.g. `data-mode="endless"|"battle"` on
`#app` or `.game-shell`). Both boards must stay playable at 390×844 and 1440×900
without horizontal scroll. Keep the existing candy/pastel look.

## Tests
Add focused UI/unit tests where logic can be tested without a browser if you extract
pure helpers (optional). Do not add a heavy Playwright suite. Existing tests must stay green.

## Verify yourself
Run `npm test` and `npm run build` in the project root and fix failures.
Do not start `vite` on port 5173. You may use another preview port only if needed
for your own check, and you must stop it before exiting.

## When done
Write `.logs/phase2-ui-summary.md` listing files changed,
how lockTick and the CPU planner are wired, layout behaviour, test/build results,
and leftover risks. Do not overwrite SPEC-PHASE2.md or the core summary.
