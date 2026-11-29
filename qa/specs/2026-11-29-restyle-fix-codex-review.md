# 2026-11-29 restyle fix — independent AI code review

Scope: `git diff 2da18a3..HEAD` (excluding PNG and package-lock), read-only review.

## Round 1

### Verdict
REQUEST_CHANGES

### Blocking
1. `qa/baselines/`: The diff adds new baselines for intentional visual changes, but the repo instructions require maintainer approval before updating them. The before/after evidence is present; record the maintainer’s approval before including these baseline updates.

### Non-blocking
- `scripts/visual.mjs:297-299`: Capture accepts a scene name such as `menu`, but comparison filters only by full filenames such as `desktop-menu`. Either accept scene names in comparison too or document the different behavior.
- `scripts/visual.mjs:241`: The 50 ms wait uses real time, though the fake clock controls the game loop. That makes the capture timing less explicit than the determinism notes suggest. Consider advancing the fake clock to the intended capture frame instead.

### Resolution
- Blocking 1: initial baseline set documented as submitted for maintainer review in this unmerged pull request (qa/baselines/README.md, qa/specs/visual-self-correction.md); not accepted until the maintainer approves.
- Scene filter in compare now accepts file names and scene names; the 50 ms real-time wait is commented.

## Round 2

### Verdict

APPROVE

### Blocking

None. The initial baselines are documented as submitted for maintainer review and not accepted until the pull request is approved. That approval remains the maintainer’s merge step.

### Non-blocking

- `measureLayout` lists `innerHeight` twice in its returned object. The duplicate has no effect, but one entry can be removed.
- The scene filter now matches both full filenames and scene names. The 50 ms wait is explained as allowing Chrome to finish painting without advancing the fake game clock.
