# Visual baselines

Reference screenshots for `npm run test:visual`. (繁體中文摘要：視覺比對的基準圖，由本機 Chrome 156 在 Linux headless 產生；更新前請先看規則檔。)

> **line/3d:** The PNGs and `metrics.json` in this folder are the visual baselines for the `line/3d` branch, which keeps the original 3D appearance. They are not the gem-appearance baselines of `main`. (繁體中文：本資料夾的基準圖與 metrics.json 屬於 line/3d 分支的原本 3D 外觀，不是 main 的寶石外觀基準。)

## What these are

One PNG per viewport and scene, named `<viewport>-<scene>.png`:

- Viewports: `desktop` (1440x900 @1x), `mobile` (390x844 @2x, touch).
- Scenes: `menu`, `endless`, `battle`, `pop-default`, `pop-reduced`.

`metrics.json` holds the layout measurements taken during the same capture.

All shots use `?seed=20261129` and a fake clock, so they are deterministic. See the header of `scripts/visual.mjs`.

## How they are produced

```
npm run visual:update-baselines
```

This builds the app and captures every scene into this folder. `npm run test:visual` re-captures into `qa/visual-diff/` (gitignored) and compares against these files.

## When to update them

Only for an intentional visual change that the maintainer has reviewed and approved, with before/after images attached to the PR. Do not update baselines to make a failing check pass. Follow `../specs/visual-self-correction.md`.

## Chrome version and OS affect pixels

These baselines were generated with Google Chrome 156 in headless mode on Linux. A different Chrome version, operating system or font set can change pixels everywhere. If every scene fails after such a change, first confirm it is an environment difference (for example, all scenes differ only in text anti-aliasing). Then the maintainer decides, following the rule file, whether to regenerate the baselines in the new environment.

## Initial baseline status

Initial baseline set (2026-11-29): created together with the first self-correction cycle and submitted for maintainer review in the same pull request. It is not accepted until the maintainer approves that pull request; if review asks for changes, regenerate the baselines in that pull request.
