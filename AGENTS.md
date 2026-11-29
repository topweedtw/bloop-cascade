# Bloop Cascade（啵啵連鎖） — agent workflow
- Spec: SPEC.md. Core engine (pure, deterministic, no DOM): src/core/ — built with an AI coding agent.
- UI: src/main.ts, src/ui/, src/style.css — built with an AI coding agent.
- Reviews: CODE_REVIEW.md — independent AI code review. The maintainer fixes findings and re-runs `npm test` + `npm run build`.
- IP: gameplay rules only; never use the names/art/audio of the original commercial series.
- Debug: `?seed=<n>` URL param fixes the piece sequence.
- Deploy: set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the environment (do not commit their values), then `npx -y wrangler@3 pages deploy dist --project-name puyo --branch main --commit-dirty=true`
