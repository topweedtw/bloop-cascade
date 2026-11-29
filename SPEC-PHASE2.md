# Bloop Cascade（啵啵連鎖）— Phase 2 Spec

This document is the locked Phase 2 scope. It comes from the original three-phase plan
(original plan, 2026-10: "Phase 2: CPU battle mode + garbage blocks"; AI opponent is a simple
greedy search for single-player vs-CPU) plus the project checkpoint notes at the time
(CPU 對戰、垃圾方塊抵銷與預告、鎖定延遲).

Out of scope (Phase 3 polish): sound effects, leftover UI-test gaps, "+score" contrast,
real-device performance work. Do not invent extra modes or online multiplayer.

IP: NEVER use the names "Puyo", "Puyo Puyo", "Sega", "Compile", or any of their
characters, art, sounds or terminology in code, comments, UI text or assets.
Use "blob" for pieces and "garbage" for nuisance blocks. UI copy in Traditional Chinese
plus the existing English title "Bloop Cascade".

`src/core/` stays pure and deterministic: NO DOM, NO window, NO Math.random, NO timers.
Boards and game transitions stay immutable as in Phase 1. Keep TypeScript strict.

## 1. Lock delay

Apply in the engine so both endless and vs-CPU modes get it.

- `createGame` gains optional `lockDelayTicks` (default **15**). `0` keeps Phase 1
  immediate-lock behaviour.
- `GameState` gains `lockDelayTicks`, `lockDelayRemaining`, `lockResetsUsed`.
- Add helper `isGrounded(state)`: the current pair cannot move down one row.
- Add action `lockTick` (include it in `Action`).
  - If phase is not `falling` or there is no pair: no-op.
  - If not grounded: reset `lockDelayRemaining` to `lockDelayTicks` and `lockResetsUsed` to 0.
  - If grounded and `lockDelayTicks === 0`: lock immediately (same path as Phase 1).
  - If grounded and `lockDelayRemaining > 1`: decrement by 1.
  - If grounded and `lockDelayRemaining <= 1`: lock (same path as today's immediate lock:
    `lockPair`, clear `currentPair`, phase `resolving`, soft-drop points already applied).
- Gravity `tick` when the pair can fall: fall 1 row, no points, reset lock delay and resets.
  When the pair is grounded: do **not** lock and do **not** decrement lock delay
  (UI is responsible for calling `lockTick` on a fixed interval). The pair stays in `falling`.
- `softDrop` when the pair can fall: unchanged (1 row, 1 point). When grounded: no points,
  no lock, no lock-tick side effect (no-op besides returning the same grounded pair).
- `hardDrop`: still drops to rest and locks immediately, skipping remaining lock delay.
  Hard drop still awards 0 points.
- Successful `moveLeft` / `moveRight` / `rotateCW` / `rotateCCW` while grounded:
  - If the pair is now airborne: reset `lockDelayRemaining` and `lockResetsUsed`.
  - If still grounded: if `lockResetsUsed < 8`, reset `lockDelayRemaining` to `lockDelayTicks`
    and increment `lockResetsUsed`. If the reset cap is reached, do not reset the remaining
    delay (the move/rotate still happens).
  - Failed moves/rotates do not consume or reset lock delay (including a rotate that only
    sets `quickTurn`).
- Spawn / `spawnNext` resets lock delay and resets used.
- Export `lockTick` alongside the other action helpers.
- Update existing tests that assumed "first blocked gravity tick / blocked soft drop locks
  immediately". Add new tests for delay, reset, reset cap, hard-drop skip, and `lockDelayTicks: 0`.

## 2. Garbage leftover, offset, and send

Phase 1 already has `computeGarbage`, `dropGarbage`, `queueGarbage`, and dropping up to 30
queued cells at the end of a resolve. Phase 2 uses that interface.

- `GameState` gains `garbageLeftover` (integer, starts at 0).
- Add `offsetGarbage(outgoing, incoming): { sent: number; remainingIncoming: number }`.
  Both inputs must be nonnegative integers; otherwise throw `RangeError`.
  If `outgoing >= incoming`, `sent = outgoing - incoming` and `remainingIncoming = 0`;
  else `sent = 0` and `remainingIncoming = incoming - outgoing`.
- After a chain fully ends (the empty `stepResolve` call, before dropping leftover incoming
  garbage and before `spawnNext`):
  1. Let `chainScore` be the total `scoreGained` accumulated across this chain's steps
     (track it on state or a clearly documented field; reset it when the chain starts/ends).
  2. `computeGarbage(chainScore + garbageLeftover)` → `{ count, leftover }`.
     Store `leftover` as the new `garbageLeftover`.
  3. `offsetGarbage(count, pendingGarbage)` → `{ sent, remainingIncoming }`.
  4. Set `pendingGarbage` to `remainingIncoming`, then drop it (existing max-30 batch rule)
     and spawn next as today.
  5. Surface `sent` to the caller so a battle layer can queue it on the opponent.
     Extend `ResolveResult` with `outgoingGarbage: number` (0 when a pop event is returned,
     or when no garbage is sent). Do not break existing callers that ignore the new field.
- Endless mode may compute and offset against its own `pendingGarbage` the same way;
  Phase 1 never queued any, so behaviour stays equivalent unless something queues garbage.
- Unit tests: leftover carry across two chains, exact offset both directions, outgoing
  reported only when the chain ends, pending remainder dropped, determinism.

## 3. Battle session (pure core)

Add `src/core/battle.ts` (no DOM):

- `BattleState`: `{ player: GameState; cpu: GameState; winner: 'player' | 'cpu' | 'draw' | null }`.
- `createBattle(options?: { seed?: number; colors?: number; lockDelayTicks?: number })`:
  two independent games. Derive CPU seed from the player seed deterministically
  (for example `seed ^ 0x9e3779b9`, documented) so sequences differ but are reproducible.
  Do not share one RNG across both sides.
- After a side finishes resolution (the `stepResolve` call that returns no pop events),
  apply `outgoingGarbage` via `queueGarbage` on the opponent (this is the send / 預告).
  Incoming already sits in that opponent's `pendingGarbage` and will drop when *their*
  own chain-or-lock resolution ends, as in the engine today.
- If a side enters `gameover` and the other does not, the other is the winner.
  If both are `gameover`, `winner` is `'draw'`.
- Helpers should be step-based: the UI still calls `act` / `stepResolve` / `lockTick`
  per side. Export small functions such as `applyOutgoing(battle, side, outgoing)` and
  `battleWinner(battle)` rather than hiding the engines.

## 4. CPU opponent (simple greedy search)

Add `src/core/ai.ts` (no DOM, no `Math.random`):

- `planCpuMove(state: GameState): Action[]` — a deterministic list of legal actions that
  places the current pair, ending with `hardDrop` (so the CPU skips lock delay).
  If the game is not in `falling` or there is no pair, return `[]`.
- Search only the **current** pair (simple greedy, not a deep lookahead). Enumerate legal
  placements: every column and the four orientations that `rotatePair` / `movePair` can
  actually reach from the current pair (including wall kicks / quick turn if they occur
  along a legal action path). Simulate `hardDrop` (or equivalent lock) on a copy.
- Score a placement with a clearly documented heuristic, for example:
  prefer resulting pops / higher chain score; prefer same-color adjacency;
  penalise height, especially column 2 (spawn); penalise isolating blobs.
  Ties break with a stable order: lower landing x, then orientation order
  `up, right, down, left`. Do **not** consume the game's piece-queue RNG to break ties.
- `nextCpuAction(state: GameState, plan?: Action[]): Action | null` may be provided
  so the UI can apply one action at a time.
- Tests: same state always yields the same plan; the plan is legal when applied in order
  and ends in lock/resolving; a trivial forced pop is chosen over an obviously worse dump
  (construct a small board in the test).

## 5. UI

- Start overlay: two choices, **無盡模式** and **對戰電腦**. Keyboard/touch still work
  after a mode is chosen. `?seed=` still fixes the piece sequence (and the derived CPU seed).
- Endless mode keeps the current single-board layout, HUD, preview, pause/restart,
  and 3D renderer with 2D fallback. Wire `lockTick` at a fixed **33ms** interval while
  started, not paused, no pop animation, phase `falling`, and `isGrounded(state)`.
  Do not use the gravity interval for lock delay.
- Vs-CPU mode:
  - Two boards: player (left or bottom) and CPU (right or top), labelled 玩家 / 電腦.
  - Player uses the existing Three renderer when WebGL is available, otherwise 2D.
    CPU board should use a **second 2D canvas renderer** (avoid two WebGL contexts).
  - Each side shows next/next-next preview and an incoming-garbage 預告
    (pending count, visible even at 0 or hide at 0 — prefer show when > 0, e.g.
    「垃圾 × N」). Never use franchise terminology or icons.
  - Player controls only the player board. CPU is watch-only: apply `planCpuMove` /
    one action every ~120ms, then `hardDrop`, while the CPU side is in `falling`
    and the player's input is not blocked except during pause / overlays.
  - Vs gravity is a **fixed** interval (use the initial endless interval, do not speed up).
  - Game-over overlay: 勝利 / 敗北 / 平手, plus both scores, with 再玩一次
    (same mode, new seed unless `?seed=` is set) and a way back to mode select.
  - Pause / visibility / context-loss behaviour stays as in Phase 1 (pauses the match).
- Mobile-first portrait: both boards must remain playable without horizontal page scroll
  at 390×844 and 1440×900. Existing on-screen buttons stay for the player.
- Keep `bindInput` player-only in vs mode.

## 6. Tests and acceptance (this phase)

- vitest covers lock delay, offset/leftover/outgoing, battle send + winner, AI determinism
  and a constructed greedy choice. Existing Phase 1 tests stay green (updated only where
  lock-delay changes the old immediate-lock assumptions).
- `npm test` and `npm run build` must pass.
- Do not deploy production from this work.
