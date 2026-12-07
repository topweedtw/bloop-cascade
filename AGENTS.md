# Bloop Cascade（啵啵連鎖） — agent workflow
- Spec: SPEC.md. Core engine (pure, deterministic, no DOM): `src/core/` (enforced by `tsconfig.core.json` in `npm run build` and `tests/repo.invariants.test.ts` in `npm test`).
- UI: src/main.ts, src/ui/, src/style.css — built with an AI coding agent.
- Reviews: CODE_REVIEW.md — independent AI code review. The maintainer fixes findings and re-runs `npm test` + `npm run build`.
- IP: gameplay rules only; never use the names/art/audio of the original commercial series (product text/identifiers checked by `tests/repo.invariants.test.ts`).
- Debug: `?seed=<n>` URL param fixes the piece sequence.
- Deploy: set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the environment (do not commit their values), then `npx -y wrangler@3 pages deploy dist --project-name puyo --branch main --commit-dirty=true`

## Visual changes
- After any visual change (src/style.css, src/ui/**, index.html, fonts, sprites/palettes, layout, animations), run `npm test`, `npm run build` and `npm run test:visual`.
- If `test:visual` fails, open `qa/visual-diff/report.md` and the compare/diff images and fix the code until it matches the baseline. Do not raise tolerances or edit the script.
- An intentional visual change must not overwrite baselines directly: attach before/after images and wait for maintainer approval first.
- Details: `qa/specs/visual-self-correction.md`.
