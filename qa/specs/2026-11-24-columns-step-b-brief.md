你在專案根目錄（Vite + TypeScript，分支 feat/columns-restyle）。步驟 A 已完成：src/ui/jewel-sprites.ts 與 src/ui/renderer.ts 已改成像素寶石、黑底格線盤面。先讀 design/2026-11-24-columns-restyle-plan.md 全文（特別是「視覺規格」4–8 點與「排版」），再讀 src/style.css、src/main.ts（app.innerHTML 那段與 sideMarkup）、index.html。

本步驟（步驟 B）做外框、面板、字型與排版：
1. 字型：`npm i @fontsource/press-start-2p`（SIL OFL 1.1），在 main.ts 或 style.css 匯入 400 權重 latin 子集。英數字用 'Press Start 2P'，中文 fallback 系統字型。README 加一行字型授權說明。確認 vite-plugin-singlefile build 後字型有被內嵌（dist 只有單一 index.html 也可以）。
2. 石牆紋理：新增 src/ui/stone-wall.ts，啟動時用 canvas 程式產生一張約 128x128 可無縫重複的紅棕石塊紋理（紅棕 #8a3a22、褐 #a8683a、深褐 #4a1e10 等，斜紋筆觸、不規則石塊與深色縫線，像素化），轉成 data URL，設成 CSS 變數 `--stone`（document.documentElement.style.setProperty）。純函式部分（產生像素顏色陣列）要能在 vitest 測（不碰 DOM），新增 tests/ui.stone-wall.test.ts。在 main.ts 只加一行呼叫套用，不改其他流程。
3. style.css 全面改版：
   - 頁面背景深色（近黑或深褐），拿掉粉彩漂浮光球。
   - 遊戲外框（.game-shell 或 .boards 外圈）用 var(--stone) 當背景，像參考圖那樣厚石牆包住盤面；盤面 .play-area 有深色內框與金褐細邊。
   - NEXT 槽 .next-col：黑底直立槽，金褐細邊，標籤 NEXT 用黃色像素字。
   - HUD（.hud 內的 分數／最高分／連鎖）與對戰時 .side-head 的分數與垃圾預告：黑色斜角面板（clip-path polygon 切角），黃色像素字（#ffd84a 類），標籤顯示 SCORE / HI-SCORE / CHAIN（可在 CSS 用 ::before 或在 main.ts 的 markup 加英文標籤，中文保留為 aria 或小字），數字用像素字。保留所有元素 id 與 aria-label。
   - 標題 h1「Bloop Cascade 啵啵連鎖」：金黃像素字，帶深色描邊；不要出現原作名稱。
   - 按鈕（暫停、重新開始、overlay 按鈕、底部操作鍵）：像素斜角風格（深色底、金褐邊、按下位移），不圓角或極小圓角。
   - overlay：半透明黑底，黃色像素字標題。
   - 連鎖彈字 .chain-pop：橙黃像素字。
4. 排版：
   - 桌機 ≥720px 無盡模式：盤面在左，右側欄由上到下為 NEXT、SCORE、HI-SCORE、CHAIN 面板（可把 next-col 用 CSS 或少量 DOM 搬移放到右欄上方）。
   - 桌機對戰模式：玩家盤 | 中央欄（雙方 NEXT 與分數/垃圾預告面板）| 電腦盤，接近參考圖。可以調整 sideMarkup 的 DOM 結構，但所有 id、aria-label、data-* 必須保留且唯一，main.ts 的遊戲流程與事件不改。
   - 手機 390x844：直式，盤面寬度維持可玩、不可橫向捲動、操作鍵完整可見；對戰模式兩盤都能看到（電腦盤可縮小）。
5. 自我視覺檢查：用 `timeout 120 npx vite build` 後，以 `timeout 60 npx vite preview --port 4179 --strictPort` 背景啟動（不要用 5173），再用 /tmp/uxreview 內的 puppeteer-core（createRequire('/tmp/uxreview/')('puppeteer-core')，executablePath /usr/bin/google-chrome，headless 'new'，args ['--no-sandbox','--hide-scrollbars']）在 1440x900 與 390x844 各截選單、無盡、對戰畫面到 /tmp/puyo-columns/kiro-check/，自己看圖調整到正確，最後關掉 preview 與 chrome（只關自己開的程序）。
硬性限制：
- 不能修改 src/core/** 與既有測試檔；不改遊戲規則、計時、計分、輸入邏輯。
- 不使用外部圖片、原作素材或商標；畫面文字不得出現原作名稱或公司名。
- 不要 git commit、push、部署；不要占用 port 5173；不要刪檔；不要印出環境變數或金鑰。
- 完成後 `timeout 180 npm test` 與 `timeout 180 npm run build` 必須全過。
- 最後用繁體中文簡短列出修改的檔案、排版做法、測試與 build 結果、截圖路徑。
