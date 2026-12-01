第 1 到 5 點都已修好，沒有發現阻擋級的新 bug。我跑了 `npx vitest run`，19 個檔、285 項全數通過；也跑了 `npx tsc --noEmit`，無錯誤。`npm run build` 和 `test:visual` 會寫入 `dist/`，這次只讀，所以沒跑。我沒有改任何檔案。

**1. 鍵盤與觸控連發時序：已修**
- `src/ui/input-core.ts:44-45`：觸發門檻改成 `dasMs + arrMs`，`due = 1 + floor(...)`。`:52` 的 `nextDueAt` 改成 `dasMs + fired*arrMs`。我手算 0、234、235、300、365 這幾個時間點，結果和舊版 `setTimeout 170 → setInterval 65` 一樣，觸發時間是 0、235、300…。
- `tests/ui.input-keyboard.test.ts:42-56` 的時序測試是對的：
  - 169ms 和 234ms 都還是 `[0]`，235ms 的邊界有測到。
  - 300ms 是 `[0,235,300]`。
  - `keyup` 之後計時器數量是 0。
- `:61-82` 的左右兩鍵獨立計時也對：右鍵在 20ms 按下，應在 20、255、320 觸發，測試值相符。
- `tests/touch-replay.test.ts:65-68` 明確斷言 left 在 `[0,235,300,365,430,495]` 觸發。
- 我逐一核對了修改過的 fixture，刪掉的條目都符合新時序：
  - `reset-on-blur` 在 600ms 放開，下一次重複要到 635ms，所以不觸發。
  - `third-finger-left` 在 430ms 放開，下一次要到 475ms。
  - `cancel` 在 200ms 取消，早於 235ms。
  - `drift` 在 400ms 放開，早於 430ms。
- 小問題（文件）：勘誤只附在 `design/2026-11-30-dual-thumb-control-spec.md:472-474`。正文 `:120`、`:324`（8.3 本身）、`:373`、`:381`、`:440` 仍寫「170 觸發」。勘誤要求以 8.3 為準，但 8.3 的文字也寫著 170。建議直接改這幾行正文，免得之後有人照正文改回去。
- 小問題（測試覆蓋）：`reset-on-blur`、`third-finger-left`、`cancel-mid-hold` 的按住時間現在都短於 235ms。所以「連發進行中途 reset 或 cancel」已沒有 trace 測到。建議把其中一個的按住時間拉長到 300ms 以上。

**2. deck 以外區域擋縮放：已修**
- `src/main.ts:335` 會在 shell 上切換 `has-deck`，`src/style.css:231` 設 `.game-shell.has-deck { touch-action: none; }`。`syncControls` 每次都會重新 toggle，所以斷點切換和 `?controls=buttons` 都會正確移除這個 class。
- overlay 和選單按鈕仍可點：
  - `touch-action` 只管平移和縮放，不影響 tap 產生的 click。
  - `index.html` 的三個 overlay（`main.ts:45-47`）都只有按鈕，沒有需要捲動的內容。
  - 按鈕不在 deck 裡，deck 的 `touchstart` `preventDefault` 管不到它們。
- 我沒有發現無法點擊的情況。
- 低風險，未驗證：極矮的手機直向畫面上，如果 shell 內容高於視窗，在 shell 內就無法拖動捲頁，只剩外側 12px padding 能捲。這是版面高度的問題，`touch-action` 讓它更明顯。建議用 `test:visual` 的手機尺寸確認 controls 底不超出 `innerHeight`。

**3. 按下下沉回饋：已修**
- `src/ui/touch-deck.ts:96-105` 新增 `syncPressed`，從 `model.routes` 推出哪些按鈕要設 `data-pressed`。兩指按同一鍵時，放開一指仍保持按下狀態。
- 它在 `:142`（每個 pointer 事件之後）和 `:109`（`reset` 內）各呼叫一次。CSS 規則在 `src/style.css:96`。
- `data-pressed` 不會殘留。清除路徑都有：
  - `up`、`cancel` 和重複 `down` 會在 `touchReduce`（`input-core.ts:139-141`）刪掉 route。
  - `blur`、`visibilitychange`、`orientationchange`、斷點變更、`lostpointercapture` 和 cleanup 都會走 `reset`。cleanup 的 `reset` 在 `deck.remove()` 之前執行。
- 手指從一顆鍵滑到另一顆時，下沉效果會留在起始那顆，和輸入路由一致。
- 我檢查了 CSS 權重：`.controls button[data-pressed]` 是 (0,2,1)。deck 的規則 `:217` 沒有設 `transform`、`box-shadow` 或 `filter`，所以不會蓋過它。`:hover` 的 `filter` 寫在同一條規則之前，`data-pressed` 會贏。
- 還缺的證據：沒有任何 DOM 測試或 `qa/tools` 腳本涵蓋 `data-pressed`，按下效果也沒有實機或 CDP 截圖。這點不算 bug，但上一輪說要實機確認的部分仍未補。

**4. 觸控時鐘：已修**
- `src/ui/touch-deck.ts:136` 改用 `performance.now()`，和計時器（`:89`、`:93`）同一個時鐘。`:139` 的 inputlog 仍記 `event.timeStamp`，符合上一輪的建議。
- 附註：用 inputlog 錄下的 trace 在主執行緒卡頓時，時間會和實際執行的時間不同。replay 只用 fixture，所以不影響測試。

**5. 計時器提早醒來：已修**
- `src/ui/input.ts:39` 和 `src/ui/touch-deck.ts:93` 改成 `Math.max(1, Math.ceil(...))`。
- 小數毫秒不再被截短，所以不會提早觸發。就算提早，下一次排程也至少 1ms，不會形成 0ms 的巢狀 timeout 鏈。
- 計時器遲到時改成延 1ms 而不是 0ms，影響可以忽略。

第 6 點（cancel 清掉全部狀態）和第 7 點（手機視覺場景擷取失敗）不在這次範圍，這個 commit 也沒動。第 7 點依 AGENTS.md 仍需 Weed 在合併前決定，這可以在 PR 裡處理。

結論：可開 PR
