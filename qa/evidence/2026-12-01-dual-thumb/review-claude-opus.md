審查範圍是 `git diff 192c04b -- src tests`。`qa/tools/` 目前沒有被 git 追蹤，所以 `git diff` 看不到它，我讀的是工作目錄裡的檔案。我沒有改任何檔案，也沒有跑測試。

## 阻擋

**1. 桌機鍵盤連發時序變了，與規格 2.5、8.3「與現況逐格相同」衝突。**
- 位置：`src/ui/input-core.ts:45`、`src/ui/input-core.ts:52`、`src/ui/input.ts:55-60`。
- 舊程式（`192c04b` 的 `src/ui/input.ts:30-33`）在 170ms 時只是建立 `setInterval(…, 65)`，170ms 那一刻並不觸發，所以實際觸發時間是 0、235、300、365…。
- 新的 `advance` 在 170ms 就觸發第 2 次，觸發時間變成 0、170、235、300。
- 結果：按住 235ms 時，舊版移 2 格，新版移 3 格。每次長按都提早 65ms 多走一格，桌機手感改變。
- `tests/ui.input-keyboard.test.ts:44-53` 把新時序寫成了預期值，所以測試不會抓到這個變化。
- 根源在規格本身。3.4 與 10.1 寫「t=170 觸發第 2 次」，這是誤讀舊程式，和 2.5、8.3 互相矛盾。
- 次要變化：`maxCatchUp=2` 讓計時器延遲後可以一次補 2 格，舊版 `setInterval` 不會這樣補發。
- 需要 Weed 二選一：
  - 保持現況：把公式改成第一次重複在 `das + arr`，觸控一起照做。
  - 接受新時序：修正規格 2.5、8.3，並註明桌機手感改變。

## 應修

**2. deck 以外的區域沒有擋縮放，違反規格 5.3「其餘位置仍 preventDefault」。**
- 位置：`src/ui/touch-deck.ts:169-171`、`src/style.css:50`。
- `touchstart`、`gesturestart` 的 `preventDefault` 只掛在 deck 上。`touch-action: none` 只設在 `canvas#board`、`.controls button` 和 deck 上。
- 石牆框的 padding、NEXT 欄、HUD、topbar 都還是 `touch-action: auto`。
- iOS 會忽略 `index.html:5` 的 `user-scalable=no`。所以右拇指偏出按鍵，連點落在框邊時，可能觸發雙擊縮放；兩指中有一指在 deck 外時，也可能被判成捏合。
- 規格第 6 章禁止在 `document` 層全域攔截。可行的修法是加 CSS：在 `.game-shell:has(.controls.has-deck)` 上設 `touch-action: none`，或由 main.ts 在 shell 上加 class。overlay 按鈕的 click 不受 `touch-action` 影響。

**3. 按鍵「按下下沉」的回饋可能不會出現。**
- 位置：`src/ui/touch-deck.ts:115`、`src/ui/touch-deck.ts:121`、`src/ui/touch-deck.ts:166-171`，搭配 `src/style.css:96`。
- 規格第 6 章把按下下沉列為主要回饋，現在只靠 `.controls button:active`。
- 有兩個原因可能讓它失效：
  - Chrome Android 在 `touchstart` 被 `preventDefault` 後不送 tap-down 手勢，`:active` 就不會套用。
  - 改成 `deck.setPointerCapture` 之後，Chromium 的 hover/active 狀態會跟著 capture 目標，也就是 deck 本身，而不是按鈕。
- 現有證據都是靜態截圖，沒有涵蓋按下狀態。這點我沒有實機驗證，需要用 CDP 或真機確認。
- 建議改由 route 驅動：`down` 時在對應按鈕設 `data-pressed`，`up`、`cancel`、`reset` 時清除，CSS 改看這個屬性。

## 建議

**4. 觸控用了兩種時鐘。**
- 位置：`src/ui/touch-deck.ts:124` 用 `event.timeStamp`，`src/ui/touch-deck.ts:89` 和 `:93` 用 `performance.now()`。
- Chrome 觸控事件的 `timeStamp` 是硬體時間，主執行緒卡住時會比處理當下早很多。
- 例子：卡頓約 250ms，使用者只輕推搖桿。`press` 觸發 1 格後，排程的時間點已經過了，`setTimeout(0)` 馬上再補 2 格，輕推變成走 3 格。
- 鍵盤用的是 `performance.now()`。建議觸控也一律用 `performance.now()`，`timeStamp` 只保留在 inputlog 裡。

**5. 計時器會提早醒來。**
- 位置：`src/ui/input.ts:39`、`src/ui/touch-deck.ts:93`。
- 小數毫秒的 delay 會被截成整數，計時器可能提早不到 1ms 觸發。這時 `advance` 回傳 0 格，接著重排一個 0ms 的計時器。
- 這條重複鏈是巢狀 timeout，巢狀超過 5 層後會被夾到 4ms，所以偶爾會有最多約 4ms 的抖動。改用 `Math.ceil` 就能避免。

**6. 任一指 `pointercancel` 都會清掉全部狀態。**
- 位置：`src/ui/touch-deck.ts:130-133`。
- 右區某一指被 cancel 時，左手正在按住的搖桿也會停。
- 規格 3.5 寫的是「該 pointerId 的 pointercancel」，8.2 的註解又寫「cancel 全部」，兩處說法不一。目前的做法偏保守，請 Weed 確認要哪一種。

**7. 視覺測試的手機遊戲場景無法擷取。**
- `test:visual` 手機的 endless、battle、pop 場景會報 `missing control [data-action="left"]`，原因是 `scripts/visual.mjs` 靠六鍵列操作棋子，手機改成 deck 後沒有那些按鈕。這已記在 `qa/evidence/2026-12-01-dual-thumb/README.md`。依 AGENTS.md，合併前一定要 Weed 決定。
- `qa/tools/capture-deck-mobile.mjs` 自行複製了 `visual.mjs` 的流程，之後兩邊可能逐漸不一致。

## 已檢查、沒發現問題
- **DAS/ARR**：補發上限與排程時槽的計算正確。方向左→右切換時，舊方向停、新方向立即觸發並重新計時。
- **多指路由**：第三指進左區被忽略、重複 `down` 會先結束舊的、拖出左區仍持續控制、按著從一顆鍵滑到另一顆不會再觸發。
- **pointer capture 與復位**：`up` 時先刪 route 再釋放 capture，`lostpointercapture` 不會誤觸 `reset`。`reset` 會在 `deck.remove()` 之前執行。
- **斷點切換**：`syncControls` 會先 cleanup deck 和 `bindInput`，再重新綁定。六鍵 handler 只在 `main.ts:343` 綁一次，換回六鍵後仍有效。window、document、matchMedia 的監聽器都有成對移除，沒看到洩漏。
- **3D renderer 換 canvas**：`createRenderer()` 的後備路徑在 `bindInput` 之前就換好 `board`（`main.ts:79-81` 先於 `:335`）。`board-view.ts:118` 換掉的是 NEXT 預覽的 canvas，和輸入無關。
- **`?controls=buttons` 後備**：手機會還原六鍵列加棋盤手勢，`has-deck` 的 CSS 不會套用。
- **CSS**：battle 的 `.controls button { min-height: 56px }` 權重比 deck 規則高，但仍在 64px 那排之內。短螢幕的 96px 也被 battle 的 64px 正確覆蓋。
