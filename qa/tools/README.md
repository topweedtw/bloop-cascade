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

量測 390×844、375×667、375×559（mobile、touch、DPR 2）的無盡／對戰模式，記錄 stick、⤓、↺、↻、玩家／CPU 棋盤、雙方 NEXT、HUD 各塊、side-head、topbar、玩家生成列（棋盤最上兩列）及可見遮罩 rect。錯誤 JSON 的 `stack` 欄位保留堆疊前六行，方便除錯。JSON 保留未取整的 CSS px、逐項相交 rect、棋盤底覆蓋列數及各項判定；主控台每情境一行繁中摘要，包含一般與合成垃圾的棋盤底覆蓋列數，最後總結 PASS／FAIL，成功 exit code 0、判定或執行失敗 1。

通過條件為四個熱區均在 viewport 內、無水平捲動、可見 `.controls button` 最小高至少 44px；熱區與 topbar、生成列、雙方 NEXT、HUD、side-head、CPU 棋盤的相交數為零。玩家棋盤只允許覆蓋底部兩列：只計實際與棋盤相交的熱區，以最深交集頂端至棋盤底的距離除以列高（棋盤高／12）。另外六個 deck 情境各量測選單、暫停與結算：對 stick 與三顆 deck 按鈕中心使用 `elementFromPoint`，確認命中可見遮罩內的元素，選單與結算遮罩再實際點擊確認沒有 deck 操作回饋。暫停遮罩點擊任何非 `[data-menu]` 處即繼續遊戲是既有設計，因此只做命中與 inert 檢查，不 tap；後續僅在暫停遮罩仍可見時點 `[data-resume]`。結算遮罩沒有點背景即動作的行為，維持 tap 檢查；每種遮罩均要求 `nav.controls.inert === true`，選單進入遊玩、暫停繼續及結算點 `[data-again]` 再玩後均須為 false。結算以固定 seed=1、ArrowUp 直落最多 60 次，每次等待 350ms；未取得結算遮罩會明確 FAIL 並記錄原因，不以手動顯示遮罩代替。

每個對戰尺寸另有 `syntheticGarbage` 合成情境：在同一次頁面執行中移除 `#cpu-garbage`／`#player-garbage` 的 hidden、填入 `+6`、量測並還原。記錄雙方垃圾 rect，要求兩者可見，並沿用不可疊零相交（含雙方垃圾徽章）、蓋底不超過兩列等判定，合併至該情境的 checks；這不是自然垃圾事件，也未模擬非零 safe-area。

390×844 的 `?controls=buttons` 無盡模式須沒有 `.touch-deck`、shell 無 `has-deck`、六鍵列六顆、controls 頂不小於棋盤底、按鈕最小高至少 44px、無水平捲動、nav.position 為 static；controls rect 與 before（y=768、h=64）各差不超過 1px，遊玩時 controls 不為 inert。JSON 每情境只保存一份頂層 checks，analysis 與 syntheticGarbage.analysis 只保存量測分析，不重複儲存判定。這些自動檢查仍不取代真機驗收。

指定 `--shots` 會產生 `390-endless-idle.png`、`390-endless-pressed.png`、`390-battle-idle.png`、`390-battle-pressed.png`。按下圖以 CDP touch 從搖桿中心左拖 30px，另一指按住 ↻，等待約 120ms 後截 viewport 圖並放開；不覆寫基線。

雙指工具保留原有七項語意，只保留一項「放開後 stick 復位」，另明確驗證拖出與 capture。capture 位置是按下的 zone（`.deck-stick`／`.deck-btn`），不是透明 `.touch-deck`。注入 stick 的 `pointerdown` 監聽取得 A 的瀏覽器 pointerId，使用 Runtime 在按下後、拖出前、拖出後斷言 stick 持有 capture；放開後要求方向屬性消失且 capture 解除。

拖出從中心朝左上到上緣外 48px，並核對同一 A 指標在終點的 move。水平空間足夠時要求 `|dx| > |dy|` 且方向為 `left`；390×844 中心至左邊界空間不足，因此改採 dx=-90、明確斷言上方扇區 `neutral` 及 `--origin-y` 存在。這能避免把殘留的舊方向誤當成成功，但觸控仍有瀏覽器隱式 capture，不能單獨證明顯式 setPointerCapture 呼叫不可省略。
