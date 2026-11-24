# Bloop Cascade（啵啵連鎖）— active.md
- 負責：維護者
- 正式站：https://bubble.zwlegend.com/（備用 https://puyo-9zw.pages.dev/），Pages 專案 puyo
- 技術：Vite + TypeScript + three.js（玩家 3D、對戰電腦 2D）＋ 2D 備援
- 部署：`npm test && npm run build` 後，用環境變數 `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN` 執行 wrangler pages deploy dist --project-name puyo。不要把變數值寫進倉庫
- 版控：本地 main；尚未建立 GitHub remote，未 push
- 現況：Phase 2 已上正式站（CPU 對戰、垃圾抵銷與預告、鎖定延遲）
- 驗證：正式站煙霧測試通過；證據見 qa/evidence/2026-11-23-phase2-prod-{desktop,mobile}.png
- 規則：只沿用玩法規則，不用原作名稱與素材
- 已知問題：窄螢幕標題可能換行；消除分數對比偏低；尚未在真實手機測效能；沒有音效（Phase 3）
