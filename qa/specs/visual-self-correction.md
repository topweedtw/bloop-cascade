# Visual self-correction

Project rule for any change that can alter how the game looks. (繁體中文摘要：視覺變更後必須跑測試、建置與視覺比對；失敗要自己看差異圖修到與基準一致；有意的變更要附前後圖並等維護者同意才能更新基準。)

## What counts as a visual change

Any change to one of these:

- `src/style.css`
- `src/ui/**`
- `index.html`
- fonts
- sprites or color palettes
- layout
- animations

If in doubt, treat it as a visual change.

## Required checks

After every visual change, run all three and get them passing:

```
npm test
npm run build
npm run test:visual
```

`npm run test:visual` builds, re-captures every scene (desktop 1440x900, mobile 390x844 @2x; menu, endless, battle, pop-default, pop-reduced) with `?seed=20261129` and a fake clock, then compares against `qa/baselines/`. Capture also fails on horizontal scroll, controls outside the viewport, or buttons shorter than 44px. Details are in the header comment of `scripts/visual.mjs`.

## When `test:visual` fails

The implementer (human or agent) must investigate and fix it, not hand it off:

1. Open `qa/visual-diff/report.md` to see which scenes differ and by how much.
2. Open `qa/visual-diff/<scene>.compare.png` (baseline | actual | diff) and `qa/visual-diff/<scene>.diff.png` for each failing scene.
3. Find the cause and change the code until the output matches the baseline.
4. Re-run `npm test`, `npm run build` and `npm run test:visual`. Repeat until all three pass.

Do not make a failing check pass by raising the tolerance (`--max-diff-ratio`, pixelmatch threshold) or by editing `scripts/visual.mjs`.

## When the difference is intentional

Never overwrite baselines quietly.

1. Attach the before/after images (`<scene>.compare.png`) and the reason to the PR and to the report.
2. Wait until the maintainer has looked at them and agreed.
3. Only then, in the same PR, run `npm run visual:update-baselines`.
4. The commit message must say which scenes changed and why.

The baseline-update commit contains only the baseline images and the necessary explanation. Keep it separate from the feature or fix commits so it is easy to review.

## Non-deterministic results

If two runs of the same code give different results, fix the determinism of the harness first (clock, fonts, input, rendering flags). Do not loosen the tolerance to hide it. If a tolerance is truly needed, write the reason in the header comment of `scripts/visual.mjs`.

## Where it runs

Visual comparison currently runs locally only, not in CI. See `qa/specs/2026-11-29-visual-ci-proposal.md`.

## Example: first correction cycle (2026-11-29)

Three issues were fixed:

1. Garbage tile red dots were too dark. Brightened `GARBAGE_PALETTE` slots 6 and 7.
2. The canvas clear animation under `prefers-reduced-motion: reduce` flashed white, shrank and drew star sparks. It now only fades out.
3. On narrow portrait screens there was empty space above the board. The narrow-screen layout now fills the height.

Before the fixes, screenshots compared against the new baselines failed, so the differences were detected. After the fixes, `test:visual` passed.

Evidence:

- `qa/evidence/2026-11-29-restyle-fix-before/`
- `qa/evidence/2026-11-29-restyle-fix-after/`
- `qa/evidence/2026-11-29-restyle-fix-detect-before-vs-baseline/`
- `qa/evidence/2026-11-29-restyle-fix-visual-pass-report.md`

## Initial baseline status

Initial baseline set (2026-11-29): created together with the first self-correction cycle and submitted for maintainer review in the same pull request. It is not accepted until the maintainer approves that pull request; if review asks for changes, regenerate the baselines in that pull request.
