# Phase 2 core implementation brief (step 1 of 2)

You are implementing the **core + tests only** for Bloop Cascade Phase 2 in the project root.
Follow `SPEC-PHASE2.md` exactly. Do not invent extra features.
Do not implement UI yet (no edits to `src/main.ts`, `src/ui/**`, `src/style.css`, `index.html` except if a type export forces a trivial type fix — prefer keeping UI compiling by extending types in a backward-compatible way).
Do not deploy, do not git commit unless asked, do not print secrets.

IP: never use the names Puyo, Puyo Puyo, Sega, Compile, or their terminology in code, comments, or tests. Use blob / garbage / CPU / battle.

## Current engine (read these first)

- `src/core/types.ts`, `engine.ts`, `garbage.ts`, `pair.ts`, `scoring.ts`, `board.ts`, `rng.ts`, `index.ts`
- Tests: `tests/core.engine.test.ts`, `tests/core.rng-garbage.test.ts`, and other `tests/core.*.test.ts`
- Boards and transitions are immutable; clone the seeded RNG before drawing.
- `stepResolve` already drops up to 30 `pendingGarbage` on the empty (no groups) call, then `spawnNext`.
- `queueGarbage` already exists. Phase 1 never queued any.
- Today's tests expect the first blocked gravity `tick` and a blocked `softDrop` to lock immediately. Update those tests to the lock-delay rules in the spec.

## Implement

1. Lock delay as specified (default 15 ticks, `lockTick` action, reset cap 8, hard drop skips delay, blocked gravity tick does not lock or decrement, blocked soft drop is a no-op).
2. `garbageLeftover`, `offsetGarbage`, chain-end conversion + offset + `ResolveResult.outgoingGarbage`.
3. `src/core/battle.ts` and `src/core/ai.ts` as specified.
4. Export new APIs from `src/core/index.ts`.
5. Tests in `tests/` (new files are fine): lock delay, leftover/offset/outgoing, battle send + winner/draw, AI determinism + a constructed "obvious pop is chosen" case.
6. Keep TypeScript strict (`noUncheckedIndexedAccess`, `noUnusedLocals` / `Parameters`). No `Math.random`, no DOM, no timers in `src/core/`.

## Verify yourself

Install deps if needed (`npm ci` or `npm install` in the project root), then run `npm test`. Fix failures before you stop. Do not run `vite` dev server on port 5173. You may run `npx tsc --noEmit`.

## When done

Write a short summary to `.logs/phase2-core-summary.md` listing files changed, test counts, and any leftover risk. Do not overwrite SPEC-PHASE2.md.
