# Bloop Cascade／啵啵連鎖本機工具

本機手動執行，不進 CI；先 `npm run build`。使用現有的 puppeteer-core 與 Vite，不新增依賴。雙指工具需要 Node.js 22+（原生 WebSocket）。Chrome 預設為 `$CHROME_PATH` 或 `/usr/bin/google-chrome`，兩支皆可指定 `--chrome <路徑>`。

```sh
node qa/tools/cdp-two-finger.mjs
node qa/tools/cdp-two-finger.mjs --headed
node qa/tools/capture-deck-mobile.mjs --out qa/visual-diff/deck-actual
```

雙指工具自行啟動 dist 的 Vite preview，以 390×844 @2x、mobile／touch 開啟 `/?seed=1&inputlog=1`，進入無盡模式。A 左拖 30px 並保持約 500ms，B 約在 100、200、300ms 點 cw。CDP touch id 與瀏覽器 pointerId 不必相同；B 每次重新按下也可能取得新 pointerId。工具從 console JSON 檢查 down 目標、指標身分、移動座標、同時按壓時的 stick 左向狀態及正常放開，輸出 PASS／FAIL、事件數與 exit code（成功 0，失敗 1）。這只證明事件接線，不證明真機手感、Safari 手勢或 DAS／ARR 的逐格時序。

擷取工具獨立複製 `scripts/visual.mjs` 的 seed、假時鐘、場景流程與 Chrome 繪圖設定，只將操作換成 keydown 立即 keyup 再 step(16)。輸出四張 `mobile-{endless,battle,pop-default,pop-reduced}.png` 與 `metrics.json`，包含 controls／board rect、按鈕最小高度與水平捲動。截圖與原腳本相同，使用 viewport screenshot（不設 fullPage），每場景使用新的瀏覽器 context。摘要列出通過場景數及 exit code（成功 0，場景／版面／執行失敗 1）。兩支工具都會關閉 Chrome 與 preview。

僅比對這四張，避免預設全場景比對把未擷取的 desktop／menu 列為缺圖：

```sh
node scripts/visual.mjs compare --actual qa/visual-diff/deck-actual --scenes mobile-endless,mobile-battle,mobile-pop-default,mobile-pop-reduced
```

預設全場景指令 `node scripts/visual.mjs compare --actual qa/visual-diff/deck-actual` 也能讀取這些檔案，但缺少其他場景會失敗。deck 與舊手機基線的預期差異仍會回報失敗；請檢視 report.md 與 compare／diff 圖，交維護者審閱，不覆寫基線或放寬容差。工具需要可監聽本機連接埠的環境。
