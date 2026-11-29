# Proposal: running visual regression in CI

Status: for the maintainer to decide. No workflow is changed by this document. (繁體中文摘要：提案是否把視覺比對放進 CI，兩個選項與風險，結論待維護者決定。)

## Background

`npm run test:visual` currently runs only on a developer machine (see `qa/specs/visual-self-correction.md`). Nothing stops a visual regression from being merged if the check is skipped.

## Option A: keep it local

- No change. Contributors run `npm run test:visual` as the rule requires.
- Pros: no CI cost, no environment mismatch, baselines stay valid.
- Cons: relies on discipline; nothing enforces it.

## Option B: separate visual workflow

- Add a new, independent workflow file. Leave the existing `ci.yml` untouched.
- Run `npm run test:visual` in a container with a pinned Chrome version (and pinned fonts).
- On failure, upload `qa/visual-diff/` as an artifact so reviewers can open `report.md` and the `*.compare.png` files.
- Start as a non-required check. Promote to required only after it has been stable for a while.

## Risks of Option B

- **Environment drift.** Current baselines come from Google Chrome 156 on a local Linux machine. A CI container with different Chrome or fonts will render different pixels, so the baselines would need to be regenerated in the CI environment (and then local runs may no longer match CI).
- **Run time.** Needs a build, a Chrome start and 10 screenshots, plus container pull. Expect a few minutes per run; measure before deciding.
- **Artifact size.** Each failing run uploads up to 10 scenes x 3 PNGs (diff, compare, actual). Mobile images are 2x. Set a short retention period.

## Decision

Pending maintainer decision. (待維護者決定。)
