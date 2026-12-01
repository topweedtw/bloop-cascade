# Bloop Cascade（啵啵連鎖）雙拇指街機操控 — 細部 spec

- 日期：2026-11-30
- 狀態：**草案，尚未實作**。本文件只描述要做什麼，程式碼目前仍是現況（六鍵列＋棋盤單指手勢）。
- 依據：worktree `/workspace/scratch/puyo-preview-split`，HEAD `d6943a4`（含 restyle，在 `25069ef` 之上）。
- 讀過的檔：`SPEC.md`、`src/ui/input.ts`、`src/main.ts`、`src/style.css`、`index.html`、`qa/specs/visual-self-correction.md`、`qa/baselines/README.md`、`package.json`、`/workspace/projects/puyo-web/active.md`。
- 沒有讀 `scripts/visual.mjs` 與 `qa/baselines/metrics.json`；凡是需要實測版面高度的數字都標「推估」，實作第一步要用 `metrics.json` 核對。
- 決策者：Weed。第 11 章列出待決事項。

---

## 0. 現況（以程式為準）

| 項目 | 現況 | 出處 |
|---|---|---|
| 手機按鈕 | 棋盤下方 `nav.controls` 六鍵：← ↺ ↻ → ↓ ⤓ | `src/main.ts` 約 48 行 |
| 按鈕事件 | 每顆 `[data-action]` 只綁 `pointerdown`（`preventDefault` 後觸發一次），**沒有按住連發** | `src/main.ts` 約 290–301 行 |
| 鍵盤移動 | ←/→/↓ 按下立刻動一格；170ms 後每 65ms 一格（`setTimeout` 170 → `setInterval` 65） | `src/ui/input.ts` `keydown` |
| 鍵盤其他 | Z＝逆時針、X＝順時針、Space/↑＝直落、P/Esc＝暫停、R＝重來；`event.repeat` 只放行 ←/→/↓ | `src/ui/input.ts` |
| 失焦 | `window` `blur` 清掉所有 held timers | `src/ui/input.ts` `blur` |
| 棋盤手勢 | 單指；`setPointerCapture`；位移每超過 `max(18, cellSize/2)` 觸發一次 left/right/softDrop；`pointerup` 時 `dy > 48` 且 `< 240ms` → hardDrop，否則 `|dx| < 12 && |dy| < 12` → rotateCW | `src/ui/input.ts` `pointerMove`/`pointerUp` |
| 多點 | 無。`startX/startY/lastX/lastY` 是單一變數，第二指會覆蓋第一指的狀態 | `src/ui/input.ts` |
| touch-action | `canvas#board` 與 `.controls button` 都是 `touch-action: none` | `src/style.css` |
| 手機版面 | `@media (max-width: 719px)`：`--pbw: min(300px, calc((100dvh - 180px) / 2), calc(100vw - 148px))`，`--colw: 88px`，`.controls button { min-height: 64px }`；battle `--pbw: min(300px, calc((100dvh - 214px) / 3.1), calc(100vw - 148px))`，按鈕 56px | `src/style.css` |
| viewport | `maximum-scale=1, user-scalable=no, viewport-fit=cover` | `index.html` |
| 視覺基線 | desktop 1440×900 @1x、mobile 390×844 @2x（touch）；場景 menu／endless／battle／pop-default／pop-reduced；`?seed=20261129`＋假時鐘；擷取時另檢查水平捲動、控制項出畫面、按鈕矮於 44px | `qa/specs/visual-self-correction.md`、`qa/baselines/README.md` |
| 視覺測試位置 | 只在本機跑，不在 GitHub CI | `qa/specs/visual-self-correction.md` |
| 實機 | UseM4max Safari 只作合併前抽查，不共享 Playwright；Weed 決定不用真 iPhone 當例行測試 | brief |

390×844 下的現況尺寸（由 CSS 算出）：

- endless：`--pbw = min(300, (844−180)/2 = 332, 390−148 = 242) = 242px`，**受寬度限制**。棋盤 242×484，`cellSize ≈ 40.3px`，棋盤手勢門檻 `max(18, 20.2) ≈ 20px`。石牆框寬 = 242 + 118 = 360px（`style.css` 註解：frame = pbw + 118px）。
- battle：`--pbw = min(300, (844−214)/3.1 ≈ 203, 242) ≈ 203px`，`--cbw ≈ 112px`。玩家棋盤約 203×406，電腦棋盤約 112×223。框寬約 203 + 88 + 10 + 20 = 321px。

---

## 1. 目標與非目標

### 目標
1. 手機直式（`max-width: 719px`）改成「左手撥、右手轉」的雙拇指操控：左拇指虛擬類比搖桿負責左右移動與軟降，右拇指負責旋轉與直落。
2. 兩手可同時操作：左拇指按住向左連移的同時，右拇指可以連點旋轉，兩邊互不打斷。
3. 不用看按鈕也能打：左區落點不必精準（相對式搖桿），右區鍵位大、位置固定。
4. 搖桿連移的手感與鍵盤一致：DAS 170ms、ARR 65ms。
5. 輸入判定（死區、方向、DAS/ARR、直落判定）抽成純函數，鍵盤、虛擬搖桿、日後的 Gamepad 走同一條，可用 vitest 重放驗證。

### 非目標
- 遊戲規則不變：`src/core/` 一行不改（移動、旋轉、踢牆、快速 180° 轉、軟降計分、鎖定延遲都不動）。
- 不加第 6 色。顏色數仍 4（可設 3–5），與 `SPEC.md` 一致。
- 不改 renderer 預設：預設仍是 2D canvas，`?renderer=3d` 仍可用；搖桿與 renderer 無關。
- 桌機（`min-width: 720px`）不變：鍵盤配置、六鍵列、版面都不動。
- 不做 Gamepad API 實作（只定接口，見第 8 章）。
- 不做手機橫式專用版面（橫式 844 寬會落在桌機版面，維持現況；列為第 11 章待決）。
- 不做震動回饋為主的設計（見第 6 章）。
- 不把視覺測試加進 CI。
- 不改 CPU 行為、不改 pacing（`gravityInterval`）。

---

## 2. 螢幕配置

### 2.1 範圍判定
- 雙拇指模式只在 `matchMedia('(max-width: 719px)')` 成立時啟用，與 `style.css` 現有手機斷點同一條線。不另外用 `(pointer: coarse)` 判斷，避免版面與輸入模式分家（列為待決 D7）。
- 寬度跨越 719/720 時（例如旋轉螢幕），先把所有搖桿／右區狀態復位，再切換模式。

### 2.2 六鍵列怎麼處理
- 手機：`nav.controls` 內容換成「操控台」（下稱 deck）：左區搖桿＋右區鍵。**六鍵列在手機上拿掉**，不是把六鍵換成一個搖桿圖。
- 後備：URL 參數 `?controls=buttons` 時，手機仍顯示原六鍵列＋原棋盤手勢（與 `?renderer=3d`、`?seed=` 同一種除錯參數慣例）。不做設定選單（YAGNI；列為待決 D2）。
- 桌機：六鍵列照舊。
- deck 外層仍用 `<nav class="controls">`，右區三鍵仍是 `<button>`，讓視覺擷取既有的「控制項不得超出畫面、按鈕不得矮於 44px」檢查繼續套用到新鍵（沒讀 `visual.mjs`，以 `visual-self-correction.md` 的描述為準；實作時要確認檢查的 selector 仍命中，不得改 `scripts/visual.mjs`）。

### 2.3 endless（390×844）
- 垂直預算（推估，topbar 高度未實測）：
  - 上下頁面 padding 12+12 = 24px（headless 無 safe-area）。
  - topbar ≈ 38px（推估：按鈕 padding .65rem×2 ≈ 21px＋10px 字 ×1.3 ≈ 13px＋邊框 4px）。
  - 兩個 grid gap 10+10 = 20px。
  - 石牆框內容 = 棋盤 484＋padding 20 = 504px。
  - 現在 controls 64px。
  - 剩餘 ≈ 844 − 24 − 38 − 20 − 504 − 64 ≈ **194px**（推估），目前由 `1fr` 的石牆框吃掉（棋盤置中）。
- 新 deck 高度 `--deckh: 144px`（推估，依據：右區兩排＝直落條 44px（44px 最小點擊）＋gap 8px＋旋轉鍵 92px；144 < 64 + 194，所以 390×844 下石牆框仍有約 114px 餘裕，**棋盤不縮**）。
- 棋盤不會因此變大：390 寬時 `--pbw` 受 `100vw − 148px = 242px` 限制，與高度無關。要變大只能縮右欄 `--colw: 88px` 或框 padding，這不在本次範圍（待決 D6）。
- 短螢幕保護：endless 的 `--pbw` 高度項由 `calc((100dvh - 180px) / 2)` 改為 `calc((100dvh - 180px - (var(--deckh) - 64px)) / 2)`。180px 原本已含 64px controls，這裡只扣多出來的 80px。390×844 時為 (844 − 260)/2 = 292 > 242，結果不變。
  - 以 375×667 為例：(667 − 260)/2 ≈ 203px，比現況 227px 小。為避免小手機棋盤縮太多，`@media (max-width: 719px) and (max-height: 720px)` 時 `--deckh: 96px`（推估門檻；96 = 44 + 8 + 44，兩排都守住 44px 最小點擊）。此時 (667 − 212)/2 ≈ 227，與現況相同。
- 左右區寬度：deck 寬 = 框寬 360px，區間 gap 12px（推估，與 `.boards` 的 `column-gap` 10–16px 同一量級，讓拇指有明顯的分界）。左區 55% ≈ 191px，右區 45% ≈ 157px（推估，理由：搖桿需要左右各 40px 行程加落點誤差，旋轉鍵每顆仍有約 74px 寬）。

### 2.4 battle（390×844）
- 垂直預算（推估）：24 + 38 + 20 + 石牆框（10 + 電腦 223 + gap 12 + 玩家 406 + 10 ≈ 661）+ 現在 controls 56 ≈ 799，剩約 **45px**。
- deck 高度 `--deckh: 64px`（推估：沿用 endless 現有 `min-height: 64px`；比 battle 現有 56px 多 8px，落在約 45px 餘裕內，**battle 的 `--pbw` 公式不改，棋盤不縮**）。必須用 `metrics.json` 核實餘裕 ≥ 8px；若不夠，改成把 battle 公式的 214 改為 222（棋盤約 −2.6px），並在 PR 中標出。
- battle 單排配置：左區 50%，右區 50%（框寬約 321px，扣 gap 12 後各約 154px）。右區由左到右：⤓ 44px 寬、↺ 約 51px、↻ 約 51px（gap 4px，推估）。全部高 64px。
- battle 與 endless 的差別只在 deck 高度與右區排法；判定邏輯、數值完全相同。

### 2.5 桌機
完全不變：鍵盤（`input.ts` 現有語意）、六鍵列、版面、桌機基線。

---

## 3. 左區搖桿

### 3.1 相對式（選定）
- 手指在左區任意位置按下，那一點就是搖桿原點，底座與搖桿頭出現在該處。
- 理由：
  1. 「不用看也能打」：固定式要求拇指落在底座中心，否則一按下就偏向某方向，會誤移；相對式落點誤差不會變成誤操作。
  2. 左區高度在 battle 只有 64px，固定式底座畫不下完整行程；相對式靠 pointer capture，手指可以拖出左區之外繼續操作，左區只負責「接住按下那一刻」。
- 閒置時在左區中央畫一個淡化的底座當提示（靜態，不動畫，避免破壞假時鐘下的截圖決定性）。

### 3.2 方向
- 四向判定，只用三個：左、右、下。上方扇區＝空檔（不觸發任何動作）。不把「上推」做成直落，避免左拇指上下撥動時誤直落（直落在右區，見第 4 章）。
- 扇區以 45° 對角線分界：`|dx| >= |dy|` 為水平（看 dx 正負），否則 `dy > 0` 為下、`dy < 0` 為上（空檔）。
- 不做斜向同時「左＋下」。理由：避免移動時誤軟降（軟降每格加 1 分且會讓 pair 更快觸底鎖定）。鍵盤仍可同時按 ← 與 ↓（鍵盤行為不變）。
- 方向切換（例如左 → 右）：舊方向的連發停止，新方向立刻觸發一格並重新計 DAS。
- 進入上方空檔或回到死區：停止連發，不觸發。

### 3.3 死區
- 啟動距離 18px：手指離原點的距離 ≥ 18px 才有方向。出處：`input.ts` 棋盤手勢門檻 `max(18, cellSize/2)` 的下限 18。
- 釋放距離 12px：已有方向時，距離 < 12px 才回到中立（遲滯，避免在邊界抖動來回觸發）。出處：`input.ts` 輕點判定 `|dx| < 12 && |dy| < 12`。
- 刻意**不**用 `cellSize/2`：拇指行程與棋盤縮放無關；battle 棋盤 `cellSize ≈ 33.8px` 時 `cellSize/2 ≈ 17` 也會落回 18，結果相同。
- 搖桿頭最大行程 40px（推估，依據：約 2 × 啟動距離 18px 再留餘裕；也約等於 390 寬 endless 的一格 `cellSize ≈ 40.3px`）。
- 拖拉跟隨（leash）：手指距原點超過 40px 時，原點沿手指方向被拖著走，維持距離 40px。這樣手指往左拖很遠後要反向，最多回拉 40 + 18 = 58px 就會變成向右，不必回拉整段距離。

### 3.4 DAS／ARR
- 與鍵盤對齊：進入方向的當下觸發 1 次（t=0），170ms 後才開始每 65ms 一次，第 2 次在 t=235（之後 300、365…）；170 當下不觸發。出處：`input.ts` `setTimeout(…, 170)`、`setInterval(…, 65)`。
- 軟降（下）同一組數值，與鍵盤 ArrowDown 相同。
- 推越滿連移**不**變快：ARR 固定 65ms。理由：與鍵盤一致、可預測的格數、測試簡單。類比式變速列為待決 D3。
- 補發上限：計時器被延遲（背景分頁、主執行緒卡頓）時，一次最多補發 2 格。依據：`main.ts` `frame()` 把 elapsed 夾在 100ms，ceil(100/65) = 2。
- 動作仍經 `act1()`：暫停、動畫中、非 falling 階段時動作被丟棄，與鍵盤相同，不排隊。

### 3.5 復位
以下任一情況，搖桿立即回中立、停止連發、搖桿頭回原點並隱藏底座：
- 該 `pointerId` 的 `pointerup`。
- 該 `pointerId` 的 `pointercancel`（iOS 系統手勢、來電、通知下拉時會發生）。
- `lostpointercapture`。
- `window` `blur`（與鍵盤 held timers 一起清）。
- `document.hidden` 為 true（現有程式已在此時暫停）。
- 暫停覆蓋層、模式選單、遊戲結束覆蓋層出現。
- 寬度跨越 719/720 或 `orientationchange`。
- 指標**離開左區不復位**：按下時已 `setPointerCapture`，手指拖出左區（甚至拖到棋盤上）仍持續控制搖桿。理由：拇指在不看畫面時一定會漂移，離區就斷會變成「突然不動」。（待決 D4 可改成離開 deck 範圍就復位。）

---

## 4. 右區

### 4.1 旋轉鍵
- endless（deck 144px）：下排左 ↺（逆時針），下排右 ↻（順時針），每顆約 74×92px（推估，由 2.3 節寬度扣 gap 8px 算出）。
- battle（deck 64px）：⤓、↺、↻ 一排，旋轉鍵約 51×64px（推估）。
- 位置理由：↻ 在最右，是右拇指自然落點；↺ 往內一格。與鍵盤 Z（逆）在左、X（順）在右的相對位置一致。
- 觸發：`pointerdown` 當下觸發一次（與現有按鈕相同，延遲最低）。手指按著滑到另一顆鍵**不**觸發（只有 `pointerdown` 算一次按壓）。
- **不做按住連轉**。理由：`SPEC.md` 的快速 180° 轉靠「同一鎖定窗內連續兩次旋轉」；按住自動連轉會造成意外的快速轉；手動連點已足夠快。

### 4.2 直落：獨立鍵（選定）
- endless：右區上排一條 ⤓，約 157×44px（44px 最小點擊）。要往上伸拇指才按得到，屬刻意動作，降低誤直落。
- battle：⤓ 在右區最左，44×64px，與 ↺ 之間有間隔。
- 不採用「右區快速下滑＝直落」。理由：旋轉鍵在 `pointerdown` 就觸發，若同一區又要判斷下滑，等於每次下滑都先轉一次；要避免就得延後旋轉到 `pointerup`，失去即時感。
- 若 Weed 仍要下滑直落（待決 D1），門檻沿用棋盤手勢：下滑距離 `dy > 48px` 且 `< 240ms`（出處：`input.ts` `pointerUp`），而且只在 ⤓ 鍵以外的右區空白處起手時才判斷，不影響旋轉鍵。
- 直落不做按住連發（與鍵盤 Space/↑ 一樣，`event.repeat` 被擋掉）。

---

## 5. 多點觸控模型

### 5.1 路由
- 每個 `pointerId` 在 `pointerdown` 時依命中元素決定歸屬，之後整段生命週期不變：
  - 命中左區 → `stick`；
  - 命中右區某鍵 → `button:<cw|ccw|drop>`；
  - 其他（棋盤、HUD、石牆框）→ `ignored`（雙拇指模式下）。
- 歸屬後立刻對該元素 `setPointerCapture(pointerId)`，後續 `pointermove`／`pointerup`／`pointercancel` 只看 `pointerId`，不看座標落在哪。
- 路由表 `Map<pointerId, Route>`；`pointerup`／`pointercancel`／`lostpointercapture` 時刪除。

### 5.2 同時操作
- 左區 stick 與右區按鍵各自獨立：左拇指按住向左（每 65ms 一格）時，右拇指每次 `pointerdown` 都立即旋轉一次，兩者互不重設對方的計時。
- 測試會明確驗證這個情境（第 10 章 trace `hold-left-tap-cw`）。

### 5.3 第三指與重複指
- 左區同時只允許一個 stick 指標。已有 stick 時，再按進左區的指標標為 `ignored`，**不搶控制權**；原 stick 放開後，下一個新的 `pointerdown` 才會成為 stick。
- 右區可以有多個指標同時按著；每個新的 `pointerdown` 都算一次按壓（例如右手兩指交替點 ↻）。
- 其餘位置的指標一律 `ignored`，但仍 `preventDefault`，避免觸發捲動或縮放。

### 5.4 與現有棋盤單指手勢的關係
- 雙拇指模式下，**停用棋盤手勢**（不呼叫 `input.ts` 的 pointer 處理，或在處理器開頭直接 return）。棋盤只保留 `touch-action: none`。
- 理由（衝突）：
  1. 右拇指要點旋轉時若偏到棋盤上，現有邏輯會判成輕點 `|dx| < 12 && |dy| < 12` → rotateCW，變成「多轉一次」。
  2. 左拇指往下撥若起點落在棋盤，`dy > 48` 且 `< 240ms` 會被判成 hardDrop，直接落地，無法挽回。
  3. 現有處理器只存一組 `startX/startY`，不分 `pointerId`；第二指會覆蓋第一指的起點，判定錯亂。
- 後備：`?controls=buttons` 時恢復原六鍵＋原棋盤手勢（照現狀，不另修）。若之後要在雙拇指模式下保留棋盤手勢，必須先把處理器改成只認第一個 `pointerId`，並列為待決 D5。

---

## 6. iPhone Safari 注意事項

| 項目 | 做法 |
|---|---|
| `touch-action` | deck、左區、右區按鈕、棋盤都設 `touch-action: none`。停止依賴 `user-scalable=no`（iOS 10 之後 Safari 會忽略它以保留縮放）。 |
| `preventDefault` | deck 上的 `pointerdown` 呼叫 `preventDefault()`。另在 deck 根元素加 `touchstart`／`touchmove` 監聽，`{ passive: false }` 並 `preventDefault()`，作為 `touch-action` 沒生效時的保險。不在 `document` 層全域攔截，overlay 按鈕的 `click` 才不會受影響。 |
| 雙指縮放 | 雙拇指分別在左右區、往外拉開，就是 Safari 的捏合手勢。靠上列兩項擋；另監聽 Safari 專有的 `gesturestart`／`gesturechange` 並 `preventDefault()`。合併前要在 UseM4max Safari 抽查（見第 10 章，Mac 無觸控只能驗部分）。 |
| 雙擊縮放 | 連點 ↻ 很容易觸發雙擊縮放。`touch-action: none` 會停用；按鈕再加 `-webkit-user-select: none; -webkit-touch-callout: none;`，避免長按跳出選字或選單。 |
| 邊緣返回手勢 | Safari 的左緣右滑返回無法用 `preventDefault` 可靠取消。左區從頁面 padding 12px（`max(12px, env(safe-area-inset-left))`）之後才開始，按在螢幕最左緣的觸點不會落在左區。相對式搖桿原點若距左區左緣 < 18px，原點往內夾到 18px（推估，依據：等於啟動距離，保證向左推仍有完整 18px 可觸發）。返回手勢若真的發生，會收到 `pointercancel` → 搖桿復位（3.5 節）。 |
| 頁面捲動 | `body` 已有 `overscroll-behavior: none`；手機版 `.game-shell` 以 `min-height: calc(100dvh − safe-area)` 填滿高度。deck 加高後整頁仍須 ≤ 100dvh，不得出現垂直捲動；視覺擷取已檢查水平捲動，垂直部分由第 10 章的 vitest 外加截圖人工確認。 |
| `100dvh` | Safari 工具列收合／展開會改變 `100dvh` 並觸發 `resize`；現有 `resize` 會 `renderer.resize()`。搖桿的原點以 `pointerdown` 當下的 client 座標記錄，版面移動不影響判定；`resize` 不必復位搖桿，跨越斷點才復位。 |
| 震動 | `navigator.vibrate` 在 iPhone Safari 通常不可用（未實作此 API），**不得當主回饋**。主回饋是視覺：搖桿頭跟手、方向箭頭亮起、搖桿頭殘影、按鍵按下下沉。Android 若要加震動，只能在功能偵測後當選配，預設關閉（不在本次範圍）。 |

---

## 7. 視覺

### 7.1 風格
跟 restyle 一致：石牆框（`--stone`，`ui/stone-wall.ts` 產生）、黑色斜角面板配金褐邊（`.hud > div` 的 clip-path 斜角）、像素字 Press Start 2P、黃色 `--yellow: #ffd84a`、像素寶石。**不要**通用遊戲手把風格的灰色圓形外掛搖桿、半透明 ABXY 鍵。

- deck 底：延續石牆框的材質（同 `background-image: var(--stone)`、同組 inset box-shadow 金邊），看起來是石牆框下方的一塊石台，而不是浮在畫面上的透明控制層。
- 搖桿底座：黑色八角形凹槽（與 `.next-col` 同款：黑底、2px `--gold` 邊、`--brown-dk` 外框），內有四個像素箭頭標記（←、→、↓；上方不畫）。
- 搖桿頭：一顆像素寶石（用現有方塊調色盤之一，建議用非遊戲色的金色系，避免與 4 種方塊色混淆；待決 D8）。有方向時，對應箭頭改成 `--yellow` 亮起。
- 殘影：搖桿頭移動時留 2 個淡化殘影（推估，依據：讓視覺跟手在 60Hz 下可見又不糊）。`prefers-reduced-motion: reduce` 時不畫殘影。
- 右區鍵：沿用 `.controls button` 現有樣式（斜角、金褐漸層邊、按下 `translateY(2px)`），只放大尺寸。字形 ↺ ↻ ⤓ 與現在相同，`aria-label` 沿用「逆時針旋轉」「順時針旋轉」「直接落下」。
- 左區 `role="group" aria-label="移動搖桿"`；搖桿本身不是按鈕，不進 Tab 順序（鍵盤使用者走鍵盤）。
- 閒置狀態完全靜態，沒有呼吸燈等動畫，維持截圖決定性。

### 7.2 配置草圖（390×844 endless，數字為 CSS px，標 ≈ 者為推估）

```
x=0                                                         x=390
┌──────────────────────────────────────────────────────────────┐ y=0
│  (padding 12)                                                │
│ ┌──────────────────────────────────────────────────────────┐ │ y=12
│ │ Bloop Cascade 啵啵連鎖          [暫停] [重新開始]        │ │ topbar ≈38
│ └──────────────────────────────────────────────────────────┘ │
│  (gap 10)                                                    │
│ ╔══════════════════ 石牆框 360 寬 ═════════════════════════╗ │ y≈60
│ ║                                                          ║ │
│ ║  ┌────────────────────────┐   ┌─NEXT─┐                   ║ │
│ ║  │                        │   │  ▣▣  │                   ║ │
│ ║  │                        │   │  ▣   │                   ║ │
│ ║  │     棋盤 242 × 484      │   └──────┘                   ║ │
│ ║  │     (6 × 12, 格≈40)     │   ┌SCORE─┐                   ║ │
│ ║  │                        │   └──────┘                   ║ │
│ ║  │                        │   ┌HI────┐                   ║ │
│ ║  │                        │   └──────┘                   ║ │
│ ║  │                        │   ┌CHAIN─┐                   ║ │
│ ║  │                        │   └──────┘                   ║ │
│ ║  └────────────────────────┘                              ║ │
│ ║          (框內上下餘裕 ≈114，棋盤置中)                     ║ │
│ ╚══════════════════════════════════════════════════════════╝ │ y≈678
│  (gap 10)                                                    │
│ ┌───────────── deck（石台）360 × 144 ──────────────────────┐ │ y≈688
│ │ ┌──── 左區 ≈191 ────┐ 12 ┌──── 右區 ≈157 ────┐          │ │
│ │ │                   │    │ [      ⤓ 直落    ] │ 44       │ │
│ │ │     ╭─ ⬡ ─╮       │    │                   │ 8        │ │
│ │ │   ← │  ◆  │ →     │    │ ┌──────┐ ┌──────┐ │          │ │
│ │ │     ╰─ ↓ ─╯       │    │ │  ↺   │ │  ↻   │ │ 92       │ │
│ │ │  (按哪裡就從哪裡)   │    │ │ ≈74  │ │ ≈74  │ │          │ │
│ │ │                   │    │ └──────┘ └──────┘ │          │ │
│ │ └───────────────────┘    └───────────────────┘          │ │
│ └──────────────────────────────────────────────────────────┘ │ y≈832
│  (padding 12)                                                │
└──────────────────────────────────────────────────────────────┘ y=844
   ◆ = 像素寶石搖桿頭   ⬡ = 黑色八角底座（閒置時淡化顯示於左區中央）
```

battle（390×844）deck 單排：

```
┌──────── deck ≈321 × 64 ────────────────────────┐
│ ┌── 左區 ≈154 ──┐ 12 ┌⤓ 44┐┌ ↺ ≈51 ┐┌ ↻ ≈51 ┐ │
│ │  ← ◆ →  ↓     │    │    ││       ││       │ │ 64
│ └───────────────┘    └────┘└───────┘└───────┘ │
└────────────────────────────────────────────────┘
（底座與殘影畫在 pointer-events: none 的覆蓋層，可以超出 64px 高、蓋到石牆框下緣）
```

---

## 8. 架構

### 8.1 檔案
| 檔案 | 性質 | 內容 |
|---|---|---|
| `src/ui/input-core.ts`（新） | **純函數**，不碰 DOM、`window`、計時器、`performance.now()`；時間一律由參數傳入 | 數值設定、死區／方向判定、DAS/ARR 狀態機、直落／輕點判定、指標路由表 |
| `src/ui/input.ts`（改） | DOM 轉接 | 鍵盤改用 input-core 的 repeat 狀態機；棋盤手勢在雙拇指模式下停用 |
| `src/ui/touch-deck.ts`（新） | DOM 轉接 | 建立 deck DOM、pointer 事件 → input-core、畫搖桿頭／殘影 |
| `src/main.ts`（改） | 組裝 | 依斷點與 `?controls=` 選擇掛 deck 或六鍵列；把 deck 的意圖接到現有 `actions` |
| `src/style.css`（改） | 樣式 | deck、左右區、`--deckh`、endless `--pbw` 公式 |

`src/core/` 不動。input-core 放在 `src/ui/`，因為它屬於輸入層而非遊戲規則，但遵守與 core 相同的純度規則，檔頭註明。

### 8.2 純函數接口（草案）

```ts
export type Control = 'left' | 'right' | 'down';            // 會連發的三個
export type Intent = 'left' | 'right' | 'softDrop' | 'hardDrop' | 'rotateCW' | 'rotateCCW';

export interface InputConfig {
  dasMs: number; arrMs: number; maxCatchUp: number;
  stickEngagePx: number; stickReleasePx: number; stickTravelPx: number; edgeClampPx: number;
  flickMinDy: number; flickMaxMs: number; tapMaxPx: number;
}
export const DEFAULT_CONFIG: InputConfig; // 數值見第 9 章

// DAS/ARR：每個 Control 一條
export interface RepeatState { held: boolean; pressedAt: number; fired: number }
export function press(s: RepeatState, now: number): { s: RepeatState; fires: number };   // 立即 1 次
export function release(s: RepeatState): RepeatState;
export function advance(s: RepeatState, now: number, cfg: InputConfig): { s: RepeatState; fires: number };
export function nextDueAt(s: RepeatState, cfg: InputConfig): number | null;              // 給轉接層排 setTimeout

// 搖桿
export interface StickState { originX: number; originY: number; dir: Control | null }
export function stickDown(x: number, y: number, zoneLeft: number, cfg: InputConfig): StickState; // 含 edgeClamp
export function stickMove(s: StickState, x: number, y: number, cfg: InputConfig): StickState;    // 死區、遲滯、45° 扇區、leash
export function knobOffset(s: StickState, x: number, y: number, cfg: InputConfig): { dx: number; dy: number }; // 畫面用，夾在 travel 內

// 舊棋盤手勢判定（給 ?controls=buttons 與日後重用）
export function isFlick(dy: number, dtMs: number, cfg: InputConfig): boolean;  // dy > 48 && dt < 240
export function isTap(dx: number, dy: number, cfg: InputConfig): boolean;      // |dx| < 12 && |dy| < 12

// 多點路由
export type Route = { kind: 'stick' } | { kind: 'button'; intent: Intent } | { kind: 'ignored' };
export interface TouchEvt { t: number; type: 'down' | 'move' | 'up' | 'cancel'; id: number; x: number; y: number; target: 'stick' | 'cw' | 'ccw' | 'drop' | 'other' }
export interface TouchModel { routes: ReadonlyMap<number, Route>; stickId: number | null; stick: StickState | null; repeat: Record<Control, RepeatState> }
export function touchReduce(m: TouchModel, e: TouchEvt, cfg: InputConfig): { m: TouchModel; intents: Intent[] };
export function touchAdvance(m: TouchModel, now: number, cfg: InputConfig): { m: TouchModel; intents: Intent[] };
export function touchReset(m: TouchModel): TouchModel;   // blur / cancel 全部 / 斷點切換
```

- `target` 由 DOM 轉接層用 `event.target.closest('[data-zone]')` 算好再傳進來，純函數不需要知道版面。
- 時間來源：轉接層傳 `event.timeStamp` 或 `performance.now()`；連發由轉接層依 `nextDueAt` 排單一 `setTimeout`，到期呼叫 `advance`。這樣鍵盤保有現在 `setTimeout`/`setInterval` 的精度，不被 rAF 的 16.7ms 量化。

### 8.3 共用一條路
- 鍵盤：keydown/keyup → `press`/`release`（←/→/↓），其餘鍵直接發 Intent。行為須與現況逐格相同（第一格立即、235、300、365…），`event.repeat` 規則不變。
- 虛擬搖桿：`touchReduce`/`touchAdvance` → Intent。
- 兩者最後都呼叫 `main.ts` 現有的 `actions.left()` 等，`act1()` 的擋法不變。
- 鍵盤與搖桿同時按同一方向：各自一條 repeat（等同現況鍵盤 ← 與 → 可同時按著、各自連發）。不做跨來源合併（待決 D9）。

### 8.4 Gamepad（只寫接口，非目標）
- 預留：`export interface InputSource { start(emit: (e: { t: number; control?: Control; down?: boolean; intent?: Intent }) => void): () => void }`。
- 日後 Gamepad 轉接層每個 rAF 讀 `navigator.getGamepads()`，左類比用 `stickMove` 的同一套扇區（座標換成 −1..1 乘上一個比例），十字鍵直接 `press`/`release`，A/B → rotateCW/rotateCCW。
- 本次不實作、不加測試、不加 UI。

---

## 9. 可調數值表

全部集中在 `DEFAULT_CONFIG`（CSS 尺寸在 `style.css` 變數），每項都「可調」。

| 名稱 | 預設 | 來源／理由 | 標記 |
|---|---|---|---|
| `dasMs` | 170ms | `src/ui/input.ts` `setTimeout(…, 170)`，與鍵盤對齊 | 可調（引用現有） |
| `arrMs` | 65ms | `src/ui/input.ts` `setInterval(…, 65)`，與鍵盤對齊 | 可調（引用現有） |
| `maxCatchUp` | 2 格 | `src/main.ts` `frame()` 把 elapsed 夾在 100ms；ceil(100/65) = 2 | 可調（由現有數字推得） |
| `stickEngagePx` | 18px | `src/ui/input.ts` `Math.max(18, cellSize/2)` 的下限 | 可調（引用現有） |
| `stickReleasePx` | 12px | `src/ui/input.ts` 輕點判定 `< 12` | 可調（引用現有） |
| `stickTravelPx`（行程＝leash 半徑） | 40px | 約 2×18 再留餘裕；約等於 390 寬 endless 一格 `242/6 ≈ 40.3px` | 可調、**推估** |
| `edgeClampPx` | 18px | 等於啟動距離，保證向左推有完整 18px | 可調、**推估** |
| 扇區分界 | 45° | `|dx| >= |dy|` 為水平；四向最簡單的對稱切法 | 可調、**推估** |
| 角度遲滯 | 0°（關） | 先不加；手感測試若出現左／下抖動再開 | 可調、**推估** |
| 殘影數 | 2 | 60Hz 下可見又不糊 | 可調、**推估** |
| `flickMinDy` | 48px | `src/ui/input.ts` `dy > 48`（只用於後備棋盤手勢，或 D1 若採下滑直落） | 可調（引用現有） |
| `flickMaxMs` | 240ms | `src/ui/input.ts` `< 240` | 可調（引用現有） |
| `tapMaxPx` | 12px | `src/ui/input.ts` `< 12` | 可調（引用現有） |
| 棋盤拖曳門檻 | `max(18, cellSize/2)` | `src/ui/input.ts`；只在 `?controls=buttons` 後備模式使用 | 不改 |
| 最小點擊高度 | 44px | 視覺擷取規則「按鈕不得矮於 44px」（`visual-self-correction.md`） | 下限，不可低於 |
| endless `--deckh` | 144px | 44（直落條）＋8＋92（旋轉鍵）；390×844 剩餘約 194px 內 | 可調、**推估**（待 `metrics.json` 核實） |
| 短螢幕 `--deckh` | 96px | 44＋8＋44，兩排都守 44px | 可調、**推估** |
| 短螢幕門檻 | `max-height: 720px` | 讓 375×667 的棋盤維持現況 227px | 可調、**推估** |
| battle `--deckh` | 64px | 沿用 endless 現有 `.controls button { min-height: 64px }`（`style.css`）；比 battle 現有 56px 多 8px | 可調、**推估**（餘裕約 45px 待核實） |
| 左右區比例 endless | 55 : 45 | 搖桿左右各 40px 行程＋落點誤差；旋轉鍵仍約 74px 寬 | 可調、**推估** |
| 左右區比例 battle | 50 : 50 | 右區要放 44＋2×51 加 gap | 可調、**推估** |
| 區間 gap | 12px | 與 `.boards` column-gap 10–16px 同量級，給拇指明顯分界 | 可調、**推估** |
| 右區鍵間 gap | 8px（endless）／4px（battle） | 8 與 `.controls` 現有 `gap: 8px` 相同；battle 寬度不足縮為 4 | 8 引用現有；4 **推估** |
| topbar 高 | ≈38px | 由按鈕 padding、字級估算，用於垂直預算 | **推估**（只用於計算，非設定值） |

---

## 10. 測試計畫

### 10.1 vitest（會跟著 `npm test` 在 CI 跑，屬一般單元測試，不是視覺測試）
- `tests/input-core.test.ts`：
  - DAS/ARR：`press` 在 t=0 觸發 1 次；`advance` 到 234 為 0、235 為 1、300 為 1、365 為 1；一次跳到 t=1000 只補 2 格（`maxCatchUp`）。
  - 方向切換左→右：舊方向停、新方向 t 當下 1 次並重新計 DAS。
  - 死區：距離 17.9 無方向、18 有方向；已有方向時 12 仍保持、11.9 回中立。
  - 扇區：(−20, 19) 為左、(−19, 20) 為下、(0, −30) 為空檔。
  - leash：拖到 (−100, 0) 後原點在 (−60, 0)；回拉到 (−60 + 18, 0) 變右。
  - edgeClamp：左區左緣 5px 處按下，原點 x 被夾到左緣 +18。
  - `isFlick`：(48, 100) 否、(49, 239) 是、(49, 240) 否；`isTap`：(11, 11) 是、(12, 0) 否。邊界值與 `input.ts` 現有 `>`／`<` 一致。
- `tests/touch-replay.test.ts` ＋ `tests/fixtures/touch-traces/*.json`：錄好的多指軌跡重放，餵給 `touchReduce`/`touchAdvance`，比對 Intent 與時間戳。軌跡格式：`{ t, type, id, x, y, target }[]`，另附 `expect: { t, intent }[]`。必備軌跡：
  1. `hold-left-tap-cw`：id 1 在左區按住向左 500ms；id 2 在 t=100、200、300 點 ↻。預期 left 在 0、235、300、365、430、495，rotateCW 在 100、200、300，兩串互不影響。
  2. `third-finger-left`：stick 按住時 id 3 按進左區 → ignored；id 1 放開後 id 3 仍 ignored；新 id 4 按下才成為 stick。
  3. `two-fingers-right`：右區兩指交替點 ↻，每次 down 一次 rotateCW。
  4. `cancel-mid-hold`：按住向下中途 `cancel` → 之後零觸發。
  5. `drift-out-of-zone`：stick 拖出左區到棋盤座標 → 持續觸發（target 在 down 時決定）。
  6. `slide-between-keys`：在 ↺ 按下滑到 ↻ 放開 → 只有一次 rotateCCW。
  7. `quick-turn-double-tap`：t=0、t=80 連點 ↻ → 兩次 rotateCW（快速 180° 轉由 core 決定，輸入層只負責送出兩次）。
  8. `reset-on-blur`：按住向右中呼叫 `touchReset` → 之後零觸發。
- 軌跡來源：先手寫（座標依 2.3／2.4 節尺寸）；之後可加開發用 `?inputlog=1` 在觸控裝置把 pointer 事件以 JSON 印到 console 再貼成 fixture（開發用旗標，build 裡保留但預設關閉；待決 D10）。

### 10.2 視覺（只在本機，不進 CI）
- 每個動到 `src/ui/**`、`src/style.css`、`index.html` 的步驟都跑：`npm test`、`npm run build`、`npm run test:visual`。
- 預期：desktop 五個場景**必須不變**（桌機不動）；mobile 的 endless、battle 會因 deck 改變而失敗，menu 與 pop 場景是否變動視 deck 是否在選單時顯示而定。
- 失敗處理照 `qa/specs/visual-self-correction.md`：先看 `qa/visual-diff/report.md` 與 `<scene>.compare.png`、`<scene>.diff.png`；非預期差異修到一致；**不得**調 `--max-diff-ratio`、pixelmatch threshold，**不得**改 `scripts/visual.mjs`。
- 預期內的 mobile 差異：把 `<scene>.compare.png` 前後圖與理由附在 PR，**等 Weed 看過同意**後，才在同一 PR 另開一個只含基線圖的 commit 跑 `npm run visual:update-baselines`，commit 訊息寫明哪些場景、為何改。
- 決定性：deck 閒置完全靜態、無殘影；截圖時無指標按著，所以不會出現搖桿頭。若兩次擷取結果不同，先修決定性，不放寬容差。
- 擷取時的 44px 檢查要涵蓋新的 ⤓ ↺ ↻；若檢查沒命中新鍵（selector 不同），在 PR 中回報給 Weed，不自行改腳本。

### 10.3 單指 headless 驗不了的部分與補法
- 明說：headless 截圖與單指模擬**驗不了多點觸控手感**（兩拇指同時是否順、Safari 是否把雙拇指判成捏合、邊緣返回是否搶手勢、拇指實際落點）。vitest 重放只證明「給定事件序列，判定正確」，不證明瀏覽器會送出那個序列。
- 補法（由便宜到貴）：
  1. 事件接線：本機用 headless Chrome 的 CDP `Input.dispatchTouchEvent` 送兩個 touchPoints 的序列，確認 DOM 轉接層真的把兩指分到兩區、`pointerId` 不混。做成本機手動腳本，不進 CI；腳本放 `qa/` 之外的位置須另經 Weed 同意（本 spec 不建立它，見待決 D11）。
  2. UseM4max Safari 合併前抽查：只能驗版面、`100dvh`、滑鼠模擬單指、無捲動；Mac 無觸控，不能驗雙指。不共享 Playwright，只手動。
  3. 真機手感：Weed 已決定不用真 iPhone 當例行測試。建議只在合併前由 Weed 或指定人用任一觸控手機手動玩 2–3 局，照 10.1 的八個情境勾表；是否需要這步列為待決 D11。

---

## 11. 開放決策（給 Weed）

| # | 問題 | 選項 | 建議 |
|---|---|---|---|
| D1 | 直落方式 | (a) 獨立 ⤓ 鍵；(b) 右區下滑 `dy > 48` 且 `< 240ms`；(c) 兩者都要 | (a)。旋轉要在 `pointerdown` 即時觸發，與下滑判定衝突 |
| D2 | 舊六鍵的保留方式 | (a) 只留 `?controls=buttons`；(b) 加設定選單並存 localStorage | (a)。先觀察有沒有人需要，再做選單 |
| D3 | 推越滿連移越快 | (a) 固定 ARR 65ms；(b) 依距離縮短 ARR | (a)。與鍵盤一致、格數可預測 |
| D4 | 手指拖出區域 | (a) 不復位（capture 持續）；(b) 離開 deck 就復位 | (a)。不看畫面時拇指必漂移 |
| D5 | 雙拇指模式下的棋盤手勢 | (a) 停用；(b) 保留但先改成只認第一個 `pointerId` | (a)。誤輕點旋轉、誤直落的風險大於好處 |
| D6 | 是否趁機放大手機棋盤 | (a) 不動（390 寬受 `100vw − 148px` 限制）；(b) 縮 `--colw` 讓棋盤變寬 | (a)。另開 restyle 議題，避免同一 PR 兩種視覺變更 |
| D7 | 啟用條件 | (a) 只看 `max-width: 719px`；(b) 再加 `pointer: coarse` | (a)。與現有版面斷點一致，桌機窄視窗也能看到同一版面方便除錯 |
| D8 | 搖桿頭寶石顏色 | (a) 金色系非遊戲色；(b) 用 4 色之一 | (a)。避免與棋盤方塊混淆 |
| D9 | 鍵盤與搖桿同方向同時按 | (a) 各自連發（現況語意）；(b) 合併成一條 | (a)。這次不改鍵盤語意 |
| D10 | `?inputlog=1` 開發旗標 | (a) 加，預設關；(b) 不加，fixture 全手寫 | (a)。真軌跡比手寫更能抓到漏洞 |
| D11 | 多點接線腳本與真機手感 | (a) 只做 vitest 重放；(b) 加本機 CDP 雙指腳本；(c) 再加合併前人工手機試玩 | (b)＋合併前一次 (c)，不進 CI、不當例行 |
| D12 | 手機橫式 | (a) 維持現況（落在桌機版面）；(b) 另做橫式雙拇指 | (a)。本次只做直式 |
| D13 | battle deck 高度不夠時 | (a) 64px，必要時公式 214→222；(b) 維持 56px | (a)。旋轉鍵越大越好按，棋盤最多少約 2.6px |
| D14 | `SPEC.md` 的 Touch 段落 | 實作完成後改寫成雙拇指描述 | 需 Weed 同意後才改，見第 12 章最後一步 |

---

## 12. 實作分步（本次不動工）

原則：快速序列，一次一檔或很小的一組檔；每步都能單獨通過檢查。凡動到 `src/ui/**`、`src/style.css`、`index.html` 的步驟都屬視覺變更，必跑三件：`npm test`、`npm run build`、`npm run test:visual`。不 push、不部署、不跑 wrangler，除非 Weed 另行指示。

| 步 | 檔案 | 完成定義 | 指令 |
|---|---|---|---|
| 0 | （只讀）`qa/baselines/metrics.json` | 核實 2.3／2.4 節推估的 topbar 高、endless 剩餘約 194px、battle 剩餘約 45px；數字不符就先回報、修本 spec 第 9 章 | 無（只讀） |
| 1 | `src/ui/input-core.ts` | 第 8.2 節 repeat／stick／isFlick／isTap 純函數與 `DEFAULT_CONFIG`；無 DOM、無計時器；嚴格 TS 通過 | `npm test`、`npm run build`、`npm run test:visual`（應全數不變） |
| 2 | `tests/input-core.test.ts` | 10.1 節第一組案例全過 | `npm test` |
| 3 | `src/ui/input-core.ts`（追加 `touchReduce`/`touchAdvance`/`touchReset`） | 路由、第三指、復位邏輯完成 | `npm test`、`npm run build`、`npm run test:visual` |
| 4 | `tests/touch-replay.test.ts`＋`tests/fixtures/touch-traces/*.json` | 10.1 節八條軌跡全過 | `npm test` |
| 5 | `src/ui/input.ts` | 鍵盤改用 repeat 狀態機，時序與現況相同（0／235／300…）；新增 `gestures: boolean` 參數，false 時棋盤 pointer 處理直接 return；預設 true，行為不變 | `npm test`、`npm run build`、`npm run test:visual`（應全數不變） |
| 6 | `src/ui/touch-deck.ts` | DOM 轉接：建 deck、`setPointerCapture`、`preventDefault`、`touchstart`/`touchmove` 非 passive、`gesturestart`、blur／visibility／斷點復位；尚未在 main.ts 掛上，畫面不變 | `npm test`、`npm run build`、`npm run test:visual`（應全數不變） |
| 7 | `src/main.ts`＋`src/style.css` | 手機掛 deck、`?controls=buttons` 回到六鍵＋棋盤手勢；deck 樣式、`--deckh`、endless `--pbw` 新公式；桌機不變 | `npm test`、`npm run build`、`npm run test:visual`：desktop 必須全過；mobile endless／battle 預期失敗 → 檢查 `qa/visual-diff/report.md` 與 compare 圖，非預期差異修掉 |
| 8 | （不改檔）PR 說明 | 附 mobile 各場景 `<scene>.compare.png` 前後圖與理由，等 Weed 同意 | 無 |
| 9 | `qa/baselines/*`（Weed 同意後） | 獨立 commit，只含基線圖與說明，commit 訊息列出場景與原因 | `npm run visual:update-baselines`，再跑 `npm test`、`npm run build`、`npm run test:visual` 全過 |
| 10 | （手動）UseM4max Safari | 合併前抽查：版面、無捲動、`100dvh`、`?controls=buttons`、桌機鍵盤；照 D11 決定是否加手機試玩 | 無（人工） |
| 11 | `SPEC.md`（Weed 同意後） | Touch 段落改寫成雙拇指＋後備參數 | `npm test`、`npm run build` |

步驟 1–6 不改變任何畫面，可以快速連續做完；視覺差異只集中在步驟 7，讓前後圖容易審。

---

## 附錄 A. 軟體開發審查附註（2026-11-30 17:20，只讀 `qa/baselines/metrics.json` 與 `scripts/visual.mjs`，未改結論）

kiro-cli 起草時沒讀這兩份檔。下列用現有基線數字核過，**不改第 2、9 章的建議值**，只校正「待核實」的垂直餘裕。實作前仍以 Weed 對第 11 章的決定為準。

`qa/baselines/metrics.json`（390×844，headless，無 safe-area）：

| 場景 | boardTop | boardBottom | controlsTop | controlsBottom | 按鈕最小高 |
|---|---|---|---|---|---|
| mobile-endless | 166.89 | 650.89 | 768 | 832 | 64 |
| mobile-battle | 327.44 | 733.88 | 776 | 832 | 56 |

推得（假設 `grid-template-rows: auto 1fr auto`、gap 10，所以 boards 底 = controlsTop − 10）：

- endless：boards 約 y=60–758。棋盤 242×484 在 1fr 裡上下約各 107px。現況 controls 高 64px（768–832），底下還有 12px padding。
- endless 若 `--deckh: 144`（比 64 多 80）：1fr 約少 80px，棋盤仍受寬度限制維持 242×484，**不會縮**。框內上下餘裕約各 67px（合計約 134px）。spec 寫的「框內約 114px」是扣掉框 padding 後的內容餘裕算法，方向正確，數字與 134／114 同一量級，棋盤不縮的結論成立。
- battle：玩家棋盤底 733.88 到 boards 底 766，下方約 **32px**，不是約 45px。`--deckh` 從 56 加到 64（+8）後約剩 24px，仍 ≥ 8px，**棋盤不縮、`--pbw` 公式可先不改** 的建議仍成立。若實機有 safe-area，餘裕會更少，實作時要用有 safe-area 的寬高再量一次。
- topbar 未單獨量到。boardTop 166.89 已包含 padding、topbar、gap 與框上段，不宜用「topbar ≈ 38」倒推其他高度。

`scripts/visual.mjs` 的 44px 檢查（約 172–194 行）用 `document.querySelector('.controls')` 的 getBoundingClientRect，以及 `[...document.querySelectorAll('.controls button')]` 的最小高度。只要 deck 外層仍是 `.controls`、右區三鍵仍是其內的 `button`，檢查就會涵蓋新鍵。battle 覆蓋層上的搖桿頭若不是 `button`，不會算進高度。controls 底不得超過 `innerHeight`。

## 勘誤（2026-12-01）

3.4／10.1 的 t=170 觸發第 2 次是誤讀：舊程式在 170ms 時只建立 65ms 的 interval，當下不觸發。以 2.5／8.3「與現況逐格相同」為準，鍵盤與觸控皆在 0／235／300／365…ms 觸發；第一次重複為 dasMs + arrMs，之後每 arrMs，maxCatchUp 維持不變。
