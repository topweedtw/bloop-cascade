修正後可合併

## 阻擋

無

## 應修

1. **[qa/tools/cdp-two-finger.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/cdp-two-finger.mjs#L136-L140) 與 [qa/tools/cdp-two-finger.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/cdp-two-finger.mjs#L157) — 拖出搖桿區的 pointer capture 檢查存在驗證盲點，未真正證明 `pointer-events: none` 容器 capture 有效**
   - **理由**：
     1. 腳本僅透過 `Input.dispatchTouchEvent` 送出觸控事件，而瀏覽器對觸控指標本就會在命中元素 `.deck-stick`（`pointer-events: auto`）上啟用隱式 pointer capture；即使 [src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L133) 的 `deck.setPointerCapture` 失效或被移除，拖出 zone 後的 `pointermove` 仍會經 `.deck-stick` 冒泡到 `deck`，腳本又未檢查 `deck.hasPointerCapture(idA)` 或用無隱式 capture 的滑鼠拖曳驗證，因此無法隔離驗證「透明容器 capture」是否生效。
     2. 在 390×844 無盡模式中，`points.a` 約 `(102, 722.28)`、`stickTop` 為 `612.56`，第 137 行將 `a.y` 設為 `points.stickTop - 48`（`564.56`，`a.x = 72`）後，位移為 `dx = -30, dy = -157.72`（`|dy| > |dx|` 且 `dy < 0`），實際落入上方空檔扇區，導致 `outsideDirection` 變成 `'neutral'` 而非左向。第 157 行僅斷言 `typeof outsideDirection === 'string' && outsideDirection.length > 0`，既與檢查名稱「保有方向」不符，也無法區分「確實更新為 `'neutral'`」或「卡在舊值 `'left'`」。
   - **建議修法**：在拖出前／拖出時顯式斷言目標元素的 `hasPointerCapture(idA) === true`（或加測一筆 `Input.dispatchMouseEvent` 拖出 `.deck-stick`）；拖出驗證改為明確斷言狀態轉移（例如拖至上緣外斷言 `outsideDirection === 'neutral'` 且 `--origin-y` 為負，或改從接近上緣起手斜左上拖出以斷言仍為 `'left'`），並移除第 157 行與第 158 行重複的放開復位查詢。

2. **[qa/tools/measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L58-L60) 與 [qa/tools/measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L125-L143) — 覆蓋層與 `?controls=buttons` 驗收不足，在 `z-index` 錯位或結算遮罩異常時會假通過（False PASS）**
   - **理由**：
     1. 補遺 [design/2026-12-01-dual-thumb-floating-overlay-addendum.md](file:///workspace/scratch/puyo-dual-thumb/design/2026-12-01-dual-thumb-floating-overlay-addendum.md#L112)（驗收 #8）要求涵蓋**選單、暫停、結算**三種覆蓋層，且「覆蓋層按鈕可點，點 deck 不觸發動作」；本工具完全沒有量測 `#gameover-overlay`。
     2. `containment()` 只檢查 2D 邊界盒包含（`deck.x >= o.x && ...`），未驗證堆疊順序與事件攔截。若日後誤將 `nav.controls.has-deck` 的 `z-index` 改高、或在 `.boards` 加上 `z-index`/`isolation` 建立新堆疊脈絡使 deck 壓在 `.overlay` 之上，`containment()` 仍會回傳 `pass: true`。
     3. 第 130–131 行對 `390x844-buttons` 僅檢查 `deckCount === 0`、`buttonCount === 6` 及 `navPosition` 非 `absolute`/`fixed`，未斷言 `controls.y >= board.b`、按鈕最小高 ≥ 44px、無水平捲動與 `.game-shell` 未誤掛 `.has-deck`。
     4. 對戰模式僅在開局 100ms 後（無 `#cpu-garbage`/`#player-garbage`）且 `safe-area = 0` 下量測，未覆蓋垃圾徽章顯示與 battle 公式的 safe-area 縮減分支。
   - **建議修法**：
     - 在 `containment()` 或互動步驟中，對 `.deck-stick` 與三顆 `.deck-btn` 中心點以 `document.elementFromPoint(x, y)` 驗證命中元素位於可見 `.overlay` 內，並實際送點擊確認不產生 `data-direction`/`data-pressed`；另補上觸發 `#gameover-overlay`（例如快速連按直落至結束，或至少於可見狀態下量測與命中檢查）的驗證。
     - `buttons` 情境補齊 `controls.y >= board.b`、`controlsMinButtonHeight >= 44`、`scrollWidth <= viewport.width` 與 `!shell.classList.contains('has-deck')`。

3. **[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L118-L134)、[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L172)、[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L182-L184) 與 [src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L189-L196) — 在 `pointer-events: none` 容器上 capture 與縫隙穿透失去 Safari 手勢防護**
   - **理由**：
     1. `.touch-deck` 改為 `pointer-events: none` 後，[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L133) 仍對 `deck` 呼叫 `deck.setPointerCapture(event.pointerId)`（且未包 `try/catch`）。雖然 W3C 規格與 Chromium 允許此作法，但 WebKit／Safari 對非原命中元素或 `pointer-events: none` 容器的 capture 較易出現跨版本怪癖；改在本身即 `pointer-events: auto` 的 `zone` 上 capture 較穩妥（亦為補遺 [design/2026-12-01-dual-thumb-floating-overlay-addendum.md](file:///workspace/scratch/puyo-dual-thumb/design/2026-12-01-dual-thumb-floating-overlay-addendum.md#L18) 預留之方案）。
     2. `nav.controls.has-deck`、`.touch-deck` 與 `.deck-buttons` 皆為 `pointer-events: none` 後，觸點若落在中間 12px 縫隙或右區按鍵間 8px 縫隙，事件會直接命中 `.boards`/`canvas#board`，繞過 `deck` 上的 `touchstart`/`touchmove`/`gesturestart`/`gesturechange` `preventDefault()`（[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L182-L184)）以及 `-webkit-user-select: none; -webkit-touch-callout: none`（[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L194)）。雖有 `.game-shell.has-deck { touch-action: none }` 兜底且棋盤手勢已停用，但在 iOS Safari 上雙指誤落縫隙仍提高捏合縮放或長按選字風險。
   - **建議修法**：
     - 將 capture 改在 `const captureEl = zone ?? deck` 上，以 `Map<number, Element>` 記錄並在 `up`/`reset` 對對應元素 `releasePointerCapture`（`lostpointercapture` 會冒泡，監聽可留於 `deck`），並對 `setPointerCapture` 加上保護避免異常指標拋錯。
     - 在 `.game-shell.has-deck` 補上 `user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;`，並考慮在 `.boards`（僅 `.has-deck` 期間）或 `shell` 補掛 `gesturestart`/`gesturechange` 的 `preventDefault()`（不影響 `.overlay` 按鈕 `click`）。

4. **[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L187-L190) 與 [src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L231-L234) — 刪除 `max-height: 720px` 後，在真實 iPhone Safari 工具列展開的較短 `100dvh` 視窗會超過「最多蓋 2 列」上限**
   - **理由**：
     - 在 `390×844` 與 `375×667` 無 safe-area 下，刪除原 `max-height: 720px` 規則沒有問題（實測蓋 0～1.43 列）；且 battle 公式（第 232–233 行）的 `max/min/clamp/env` 數學在一般高度與有瀏海全螢幕下（如 390×844 配 `safe-top: 47–59px, safe-bottom: 34px`）均正確守住 ≤ 2 列與按鈕 ≥ 48px。
     - **副作用在於較矮的真實手機視窗**（例如 iPhone SE 在 Safari 開啟網址列與底欄時 `100dvh ≈ 553–559px`，或寬度 < 720px 的小手機橫向如 `667×375`）：
       1. endless 的 `--deckh: clamp(168px, 26dvh, 220px)` 下限鎖死 `168px` 且無高度／safe-area 上限，在 `375×559` 時 `--pbw = 189.5px`、棋盤底約 `444.3px`、熱區頂 `379px`，已蓋到 **2.07 列**（超過 2 列）；視窗高 ≤ 520px 或 `667×375` 橫向時更會直接蓋到 `CHAIN` HUD。
       2. battle 公式的 `120px` 假設 `.side-cpu` 高度由 CPU 棋盤主導（`1.1 × pbw`），但在 `375×667` 若 `#cpu-garbage` 顯示（高約 +28px），CPU 右欄（約 `170.8px`）已高於 `cpuBoard`（`160.7px`），會把玩家棋盤下推約 10px（覆蓋由 1.04 列升至約 1.45 列）；若在 `375×559` 下，`cpuBoard` 僅 `122.4px`、右欄達 `142.8px`（有垃圾 `170.8px`），加上 battle 下限 `150px`，玩家棋盤會被蓋 **2.46 列**（有 CPU 垃圾時達 **3.97 列**）。
   - **建議修法**：為 endless 的 `--deckh` 調降下限（例如 `clamp(120px, 26dvh, 220px)`，仍遠高於 `48 + 8 + 48 = 104px`）或補上短螢幕 `max-height: 600px` 保護（例如同時將 endless／battle 的 `clamp` 下限降至 `120px`/`104px`），不影響 `390×844` 與 `375×667` 既定數值，又能守住 iPhone SE Safari 展開工具列時的 ≤ 2 列與不遮 HUD 要求。

## 建議

1. **[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L196-L210) — 閒置搖桿八角底座疊色偏濁、箭頭與可觸控範圍可發現性偏低**
   - **理由**：檢視 [390-endless-idle.png](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/390-endless-idle.png) 與 [390-battle-idle.png](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/390-battle-idle.png)，實作雖完全符合補遺第 4 章數值，但因 `::before`（實心 `--gold`）與 `::after`（實心 `#000`）各自設 `opacity: .35` 疊加，65% 金底穿透黑心導致中心呈現混濁棕黃，且 `#876437` 箭頭再乘 `.35` 在石牆上幾乎不可辨識；左區 `.deck-stick` 的 `rgba(0,0,0,.18)` 在暗磚牆與對戰黑棋盤上亦幾乎看不出範圍，新手不易察覺整個左半區都能任意落指。
   - **建議修法**：後續視覺微調（須經維護者核准）可考慮將八角底座改以單一容器群組承載 `opacity`（避免 `::before`/`::after` 各自半透明互透）、把閒置箭頭色提亮至 `--gold`，並視需要給 `.deck-stick` 加上極淡邊界提示。

2. **[src/main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L45-L49)、[src/main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L219-L287) 與 [src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L53-L60) — 覆蓋層開啟時的焦點隔離與鍵盤無障礙**
   - **理由**：選單／暫停／結算 `.overlay` 顯示時，`nav.controls.has-deck` 雖視覺與指標上被 `z-index: 4` 遮住，但仍留在無障礙樹與 Tab 順序中，VoiceOver 或鍵盤使用者可將焦點移至被遮罩蓋住的三顆 `.deck-btn`；另外（既有實作）`.deck-btn` 僅監聽 `pointerdown` 而無 `click`，鍵盤聚焦按 Enter 無動作、按 Space 會被 [src/ui/input.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/input.ts#L47-L50) 全域攔截為直落。
   - **建議修法**：在顯示任一 `.overlay` 時同步切換 `controls.inert = true`（恢復遊玩時設回 `false`），避免輔助技術與鍵盤穿透到被蓋住的懸浮操控層。

3. **[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L168)、[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L184-L190) 與 [qa/tools/measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L134) — iOS Safari `position: absolute` 風險紀錄、對戰按壓遮擋觀察與 JSON 清潔**
   - **理由**：
     - `.game-shell` 使用 `min-height: calc(100dvh - ...)` 而非固定高，若 iOS Safari 因文字放大／系統縮放使內容超過 `100dvh`，頁面可垂直捲動且 `position: absolute; bottom: 0` 的 deck 會隨殼底落在首屏以下；這是為避免 `fixed` 露出 `.overlay` 外的合理取捨，建議實機 Safari 抽查時一併確認動態字級與工具列收合。
     - 檢視 [390-battle-pressed.png](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/390-battle-pressed.png) 與 [mobile-battle.compare.png](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/mobile-battle.compare.png)，對戰模式 `↺`/`↻` 均在玩家棋盤之下、只有 `⤓` 與 `.deck-stick` 重疊底部 1.43 列；惟手指按在 `.deck-stick` 上緣時，84×84px 的 `.9` 黑色八角底座會向上多蓋住約 1–2 列，合併前真機試玩建議確認對戰底列辨識度。
     - [qa/tools/measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L134) 以參考指派 `m.checks = m.analysis.checks`，使 [overlay-metrics.json](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/overlay-metrics.json#L130-L152) 內 `analysis.checks` 與外層 `checks` 內容重複。
   - **建議修法**：第 134 行改為 `m.checks = { ...m.analysis.checks }`，並於真機／UseM4max Safari 抽查清單加入工具列展開與對戰按壓底列檢視。

---

**附：本次已確認正確之項目**
- **CSS 權重與範圍**：[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L183-L244) 新增規則全數受 `@media (max-width: 719px)` 與 `.has-deck`／`.touch-deck` 類名保護，未洩漏至桌機（[test-visual.log](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/test-visual.log#L37-L41) 桌機 5 場景 diff 0）或 `?controls=buttons`（[overlay-metrics.json](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/overlay-metrics.json#L877-L971) 數據與基線一致）；`--pbw` 三組公式未改；`.game-shell .controls.has-deck .deck-btn`（`(0,4,0)`）正確壓過對戰 `.controls button`（`(0,3,1)`）的 `min-height: 56px`；`.game-shell[data-mode="battle"] .controls.has-deck`（`(0,4,0)`）正確壓過 `nav.controls.has-deck`（`(0,2,1)`）。
- **覆蓋層堆疊（實際程式）**：[src/main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L45-L47) 中 `#mode-overlay`、`#pause-overlay`、`#gameover-overlay` 皆共用 `.boards > .overlay`（`z-index: 4`），且 `.game-shell`、`.boards` 皆無建立堆疊脈絡，與 `nav.controls.has-deck`（`z-index: 3`）在同一 `.game` 脈絡比較，三種覆蓋層實際皆能蓋住 deck（[mobile-menu.compare.png](file:///workspace/scratch/puyo-dual-thumb/qa/visual-diff/mobile-menu.compare.png) 亦可印證）。
- **透明度與動畫**：[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L204-L209)、[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L227-L229) 與 [src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L236-L242) 選擇器權重正確（閒置 `.35`/`.55`、按下 `.9`、reduced-motion 閒置 `.6` 且按下仍回落 `.9`），`.deck-knob` 維持不透明度 `1` 未被連帶變淡，且 deck 全區無 `transition` 或動畫。
- **不變項**：[src/ui/input-core.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/input-core.ts)、[src/ui/input.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/input.ts)、[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts) 與 [src/main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts) 在本次 diff 均未更動，0/235/300 時序、`data-pressed`、`.game-shell.has-deck { touch-action: none }`、各項復位事件與桌機六鍵列皆保持原狀。
