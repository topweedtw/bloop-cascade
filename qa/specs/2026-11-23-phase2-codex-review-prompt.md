You are doing an independent cross-review of Bloop Cascade Phase 2 in the project root.
The code was written by a Claude model (kiro-org claude-sonnet-5.5). You are a different model family (GPT/codex).

Read SPEC-PHASE2.md as the locked scope. Also skim:
- src/core/types.ts, engine.ts, garbage.ts, battle.ts, ai.ts
- src/main.ts, src/ui/cpu-driver.ts, src/style.css
- tests under tests/core.lock-delay.test.ts, core.garbage-offset.test.ts, core.battle.test.ts, core.ai.test.ts, ui.cpu-driver.test.ts
- Do not need to re-run the full test suite unless useful; the maintainer already verified 221 tests and the production build pass.

Rules:
- Do NOT modify product code unless you are only writing the review file.
- Do not deploy, do not commit, do not print secrets.
- Never use franchise names (Puyo, Sega, etc.) in new text except when quoting the IP prohibition.
- Write the review to qa/specs/2026-11-23-phase2-codex-review.md

Review for:
1. Spec gaps / mismatches (lock delay, garbage leftover+offset+preview, battle send, greedy AI, UI mode select / dual board / lockTick wiring / CPU plan).
2. Correctness bugs, especially race/order bugs in src/main.ts simulate(), game-over, garbage send, lock delay, and the CPU planner.
3. Type safety / immutability / determinism in core (no Math.random, no DOM, no timers in src/core).
4. Blocking issues that must be fixed before a preview deploy (crashes, broken endless mode, pieces never locking, vs mode unplayable, forbidden names in UI).
5. Non-blocking nits.

Format:
- Verdict: PASS / PASS WITH NITS / FAIL
- Blocking findings (if any): file:line, problem, suggested fix
- Non-blocking findings
- Short summary

Be concrete. Quote file paths and line numbers.
