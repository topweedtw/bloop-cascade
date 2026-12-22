# Bloop Cascade（啵啵連鎖）

在瀏覽器裡玩的連鎖消去遊戲。只沿用玩法規則，不使用原作名稱、美術或音效。

- 正式網址：https://bubble.zwlegend.com/

## 技術

Vite + TypeScript。玩家畫面用 three.js（3D），電腦對戰與備援用 2D canvas。單元測試用 vitest。

## 字型授權

像素字型使用 Press Start 2P（`@fontsource/press-start-2p`），授權為 SIL Open Font License 1.1，可商用，build 時以 base64 內嵌進單一 `index.html`。

## 本機開發

```bash
npm install
npm test
npm run dev
npm run build
```

`npm run build` 會產出 `dist/`（已列入 .gitignore）。除錯可用網址參數 `?seed=<n>` 固定方塊序列。

## 本機驗證

執行 `npm run verify` 會先跑單元測試（`npm test`），全部通過後再執行建置（`npm run build`）。

## 外觀主題

預設是 3D 外觀（three.js，玩家畫面；CPU 與 WebGL 不可用時用 2D blob 備援）。
加上 `?renderer=jewel` 切換寶石外觀（2D canvas 像素風）。兩個主題共用同一份
遊戲核心與輸入層；視覺基準圖分主題放在 `qa/baselines/3d/` 與 `qa/baselines/jewel/`。

## 部署

Cloudflare Pages 專案名稱為 `puyo`。先通過 `npm test` 與 `npm run build`，再在環境變數中設定 `CLOUDFLARE_ACCOUNT_ID` 與 `CLOUDFLARE_API_TOKEN`（不要寫進倉庫），然後：

```bash
npx -y wrangler@3 pages deploy dist --project-name puyo --branch main --commit-dirty=true
```

Preview 部署把 `--branch` 改成預覽分支即可。

## 目錄

- `src/core/`：純邏輯引擎（無 DOM）
- `src/ui/`：畫面與操作
- `SPEC.md`、`SPEC-PHASE2.md`：規格
- `qa/evidence/`：驗收截圖與報告
- `design/`：視覺改版方案

## 授權

程式碼以 MIT 授權釋出，見 [LICENSE](LICENSE)。像素字型 Press Start 2P 依 SIL Open Font License 1.1 授權（見上方「字型授權」）。
