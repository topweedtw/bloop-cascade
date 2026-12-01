# Bloop Cascade／啵啵連鎖本機工具

本機手動執行，不進 CI；先 `npm run build`。使用現有的 puppeteer-core 與 Vite，不新增依賴。雙指工具需要 Node.js 22+（原生 WebSocket）。Chrome 預設為 `$CHROME_PATH` 或 `/usr/bin/google-chrome`，三支皆可指定 `--chrome <路徑>`。

```sh
node qa/tools/cdp-two-finger.mjs
node qa/tools/cdp-two-finger.mjs --headed
node qa/tools/capture-deck-mobile.mjs --out qa/visual-diff/deck-actual
```

雙指工具自行啟動 dist 的 Vite preview，以 390×844 @2x、mobile／touch 開啟 `/?seed=1&inputlog=1`，進入無盡模式。A 左拖 30px 並保持約 500ms，B 約在 100、200、300ms 點 cw。CDP touch id 與瀏覽器 pointerId 不必相同；B 每次重新按下也可能取得新 pointerId。工具從 console JSON 檢查 down 目標、指標身分、移動座標、同時按壓時的 stick 左向狀態及正常放開，輸出 PASS／FAIL、事件數與 exit code（成功 0，失敗 1）。這只證明事件接線，不證明真機手感、Safari 手勢或 DAS／ARR 的逐格時序。

擷取工具獨立複製 `scripts/visual.mjs` 的 seed、假時鐘、場景流程與 Chrome 繪圖設定，只將操作換成 keydown 立即 keyup 再 step(16)。輸出四張 `mobile-{endless,battle,pop-default,pop-reduced}.png` 與 `metrics.json`，包含 controls／board rect、按鈕最小高度與水平捲動。截圖與原腳本相同，使用 viewport screenshot（不設 fullPage），每場景使用新的瀏覽器 context。摘要列出通過場景數及 exit code（成功 0，場景／版面／執行失敗 1）。三支工具都會關閉 Chrome 與 preview。

僅比對這四張，避免預設全場景比對把未擷取的 desktop／menu 列為缺圖：

```sh
node scripts/visual.mjs compare --actual qa/visual-diff/deck-actual --scenes mobile-endless,mobile-battle,mobile-pop-default,mobile-pop-reduced
```

預設全場景指令 `node scripts/visual.mjs compare --actual qa/visual-diff/deck-actual` 也能讀取這些檔案，但缺少其他場景會失敗。deck 與舊手機基線的預期差異仍會回報失敗；請檢視 report.md 與 compare／diff 圖，交維護者審閱，不覆寫基線或放寬容差。工具需要可監聽本機連接埠的環境。

懸浮層量測（只供本機使用，不進 CI）：

```sh
node qa/tools/measure-overlay.mjs
node qa/tools/measure-overlay.mjs --chrome /usr/bin/google-chrome --out qa/visual-diff/overlay-metrics.json --shots qa/visual-diff/overlay-shots
```

`--out` 是 JSON 檔案路徑，預設 `qa/visual-diff/overlay-metrics.json`；`--shots` 為可選的截圖目錄。工具自行尋找可用 port、啟動 dist 的 Vite preview，結束時關閉 Chrome 與 preview。請在可監聽本機 port 的環境執行。

量測 390×844、375×667（mobile、touch、DPR 2）的無盡／對戰模式，記錄 stick、⤓、↺、↻、玩家／CPU 棋盤、雙方 NEXT、HUD 各塊、side-head、topbar、玩家生成列（棋盤最上兩列）及可見遮罩 rect。JSON 保留未取整的 CSS px、逐項相交 rect、棋盤底覆蓋列數及各項判定；主控台每情境一行繁中摘要，最後總結 PASS／FAIL，成功 exit code 0、判定或執行失敗 1。

通過條件為四個熱區均在 viewport 內、無水平捲動、可見 `.controls button` 最小高至少 44px；熱區與 topbar、生成列、雙方 NEXT、HUD、side-head、CPU 棋盤的相交數為零。玩家棋盤只允許覆蓋底部兩列：只計實際與棋盤相交的熱區，以最深交集頂端至棋盤底的距離除以列高（棋盤高／12）。另外逐情境量測初始選單，以及實際點擊 `#pause` 後的可見 `.overlay`，確認 deck 完全在遮罩 rect 內。390×844 的 `?controls=buttons` 無盡模式須沒有 `.touch-deck`、六鍵列六顆且 nav 非 absolute／fixed。這些是幾何檢查，不取代遮罩互動及真機驗收。

指定 `--shots` 會產生 `390-endless-idle.png`、`390-endless-pressed.png`、`390-battle-idle.png`、`390-battle-pressed.png`。按下圖以 CDP touch 從搖桿中心左拖 30px，另一指按住 ↻，等待約 120ms 後截 viewport 圖並放開；不覆寫基線。

雙指工具保留原有七項，新增第八項「A 拖出搖桿區仍收到移動且保有方向，放開後復位」：三次 B 點按後，保持同一 A 指標，拖到 stick 上緣外 48px，核對該位置仍有 A 的 move、stick 仍有 `data-direction`，放開後屬性消失，用來驗證 `pointer-events: none` deck 上的 pointer capture。
