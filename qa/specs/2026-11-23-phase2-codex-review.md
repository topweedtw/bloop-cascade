# Phase 2 independent cross-review

## Verdict: PASS WITH NITS

## Blocking findings

None found for a preview deploy. Default lock delay, chain-end offset/send, battle winner tracking, and player/CPU scheduling are wired through the expected paths.

## Non-blocking findings

- `src/core/engine.ts:71-73` and `tests/core.lock-delay.test.ts:106-114`: with `lockDelayTicks: 0`, a grounded gravity `tick` or `softDrop` locks the pair. The locked spec says grounded gravity must neither lock nor decrement delay, and grounded soft drop must be a no-op; the zero-delay immediate lock is specified for `lockTick`. The current test codifies the implementation rather than that distinction. Keep zero-delay immediate locking on `lockTick`, and make grounded `tick`/`softDrop` return the unchanged state; update the zero-delay test accordingly. The default UI configuration is unaffected.
- `src/core/ai.ts:91-102`: the CPU's placement simulation resolves pop waves only while groups remain, then evaluates the board without making the final empty `stepResolve` call. That means it omits the real chain-end handling for queued incoming garbage (including the possible top-out after that garbage drops). Finish the resolution on the simulated copy before evaluating, and include any resulting spawn/game-over state in the heuristic. This affects CPU choices under incoming garbage, but does not prevent the match from running.

## Non-blocking nits

- Core determinism and purity checks look good: no `Math.random`, DOM/window access, or timers appear under `src/core`; the CPU planner does not consume the game RNG, and battle sides have derived independent seeds.
- The requested UI wiring is present: mode choices, player-only input, a second 2D CPU canvas, per-side previews and pending-garbage labels, 33 ms grounded lock ticks, fixed battle gravity, pause/visibility handling, and result/restart/menu controls. No prohibited franchise names were found in the reviewed product paths.
- Reviewed tests cover the required areas. The maintainer reported 221 tests and a production build pass; I did not rerun them per the review request.

## Short summary

The implementation is broadly aligned with the locked Phase 2 scope and has no identified preview-blocking crash or unusable mode. Correct the zero-delay action semantics and finish garbage handling in the CPU's simulated placement before treating those edge cases as fully spec-compliant.

## Maintainer follow-up (before preview)

Both non-blocking findings were fixed, then `npm test` (221 passed) and `npm run build` were re-run successfully:

- Grounded `tick` / `softDrop` no longer lock when `lockDelayTicks` is 0; only `lockTick` locks. Test updated.
- CPU placement simulation now finishes with the empty `stepResolve` (leftover, offset, incoming drop, spawn / game over) and clones the RNG so planning cannot mutate the live game.
