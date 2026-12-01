# 補遺：手機 deck 改為懸浮層（2026-12-01）

- 對象：`design/2026-11-30-dual-thumb-control-spec.md`（下稱原規格）。狀態：**草案，尚未實作**。
- 依據：分支 `feat/dual-thumb-controls`，HEAD `b203b12`；實測值取自 `/workspace/scratch/puyo-dual-thumb-impl/overlay/before.json`（headless Chrome，無 safe-area，`100dvh` = innerHeight）。
- 需求（Weed 12/1 11:20）：「對戰模式 方向操控區太小了 是否可以把方向操控區改成懸浮圖層？ 無盡模式雖然尺寸夠 如果改成懸浮模式 體驗會更好」。
- **取代範圍**：本補遺只取代原規格 7.1（deck 是石台、不要半透明）、2.3、2.4 裡的 deck 版面與尺寸描述，以及第 9 章的 `--deckh`、左右區比例、右區排法、短螢幕 `--deckh: 96px` 等列。判定、DAS／ARR 時序（0／235／300…，見勘誤）、路由、第三指、復位、`?controls=buttons` 與桌機都**不變**。
- 數字標記：「實測」= before.json；「推估」= 由實測值加 CSS 算出，實作後要量測核對。

## 1. 結構

| 項目 | 做法 |
|---|---|
| 不佔版面 | `.game-shell.has-deck { position: relative; grid-template-rows: auto 1fr; }`。`nav.controls.has-deck` 改 `position: absolute; left: 0; right: 0; bottom: 0; z-index: 3;`，不再佔 grid 列 |
| 為何不用 `position: fixed` | 覆蓋層 `.overlay` 是 `.boards` 內的 `absolute; inset: 0`，只蓋石牆框。fixed 加左右 12px 會比框寬，兩側各露出 3px（390 endless）、8.9px（390 battle）、16.4px（375 battle），這些條帶在選單／暫停時沒被 `.88` 黑幕蓋住。改用 absolute 時 deck 寬就是 shell 寬，也就是框寬（實測 frame.w = topbar.w），底邊就是 shell 底 = `100dvh − max(12px, safe-area-bottom)`，safe-area 左右下由 `.game` padding 自動帶入 |
| 疊放順序 | `.game`（z-index 1）是唯一的堆疊脈絡。`.game-shell`、`.boards`、`.play-area` 都不設 z-index，所以 nav（3）與 `.overlay`（4）在同一個脈絡裡比，覆蓋層會蓋住 deck，覆蓋層按鈕可點。`.chain-pop`（3）在棋盤 38% 高，與 deck 不重疊 |
| 點擊穿透 | `nav.controls.has-deck` 與 `.touch-deck` 設 `pointer-events: none`。`.deck-stick`、`.deck-btn` 設 `pointer-events: auto`。中間 12px 縫會點到棋盤或石牆，雙拇指模式下棋盤手勢已停用，所以不會有動作；`.game-shell.has-deck { touch-action: none }` 照舊，不會捲動或縮放 |
| 事件監聽 | 監聽器留在 deck 上。zone 上的 `pointerdown`、`touchstart`、`gesturestart` 會冒泡到 deck，與 deck 的 `pointer-events` 無關 |
| pointer capture | 先保留 `deck.setPointerCapture`。實作第一步要驗證容器是 `pointer-events: none` 時，capture 後的 move／up 仍送到 deck（CDP 雙指工具：stick 拖出 zone 後仍有 move）。若無效，改成在 `closest('[data-zone]')` 上 capture，並用 `Map<pointerId, Element>` 記下 capture 元素。`reset()` 與 `up` 改對該元素 `release`。`lostpointercapture` 會冒泡，可以留在 deck 上監聽 |
| deck 外觀 | 拿掉 `.touch-deck` 的石牆底與金邊 box-shadow，容器本身完全透明 |

## 2. 版面：棋盤區靠上

| 模式 | 規則（只在 `.game-shell.has-deck` 下） | 為何必要 |
|---|---|---|
| endless | `.boards { align-content: start; }`（原為 center） | 不靠上時，390×844 棋盤底會到 687.9，被熱區蓋 1.87 列（推估） |
| battle | `.boards { justify-content: flex-start; }`（原為 center） | 不靠上時，390×844 玩家棋盤底會到 766.9，被熱區蓋 3.06 列（推估），超過上限 |

選擇器要寫成 `.game-shell.has-deck[data-mode="battle"] .boards`，權重才會高過現有的 `.game-shell[data-mode="battle"] .boards`。框高變成 topbar 以下到 shell 底，空出的高度留在框底，懸浮層主要蓋在空石牆上。`--pbw` 三組公式不改，棋盤尺寸與現況相同。

## 3. 熱區尺寸

CSS（取代原 `--deckh: 144px／64px` 與 `max-height: 720px` 的 `96px`，**`96px` 那條要刪掉**。它和 endless 規則權重相同且寫在後面，不刪的話 375×667 endless 會變回 96px）：

```css
.controls.has-deck { --deckh: clamp(168px, 26dvh, 220px); }
.game-shell[data-mode="battle"] .controls.has-deck {
  --deckh: max(104px, min(clamp(150px, 20dvh, 180px),
    calc(var(--pbw) / 3 + 120px - (max(12px, env(safe-area-inset-top)) - 12px) - (max(12px, env(safe-area-inset-bottom)) - 12px))));
}
.touch-deck { height: var(--deckh); grid-template-columns: 1fr 1fr; gap: 12px; }   /* 各 calc(50% − 6px) */
.deck-buttons { grid-template-columns: 1fr 1fr; grid-template-rows: 48px 1fr; gap: 8px; } /* battle 也改成這個兩排配置 */
```

battle 的 `min(…)` 是遮擋上限（見 5.2）。無 safe-area 時它不會生效（390：187.7 > 168.8；375：168.7 > 150），所以下表不受影響。`max(104px, …)` 讓 ↺↻ 高度至少 48px（≥ 44px 檢查）。

| 畫面／模式 | deckh | 搖桿區 前 → 後 | ⤓ 前 → 後 | ↺／↻ 前 → 後（各） | 熱區頂 y |
|---|---|---|---|---|---|
| 390×844 endless | 144 → **219.4**（26dvh） | 191.4×144 → **174×219.4** | 156.6×44 → **174×48** | 74.3×92 → **83×163.4** | 688 → **612.6** |
| 390×844 battle | 64 → **168.8**（20dvh） | 168.1×64 → **168.2×168.8**（面積 2.6 倍） | 44×64 → **168.2×48** | 58.1×64 → **80.1×112.8**（2.4 倍） | 768 → **663.2** |
| 375×667 endless | 96 → **173.4**（26dvh） | 183.1×96 → **166.5×173.4** | 149.8×44 → **166.5×48** | 70.9×44 → **79.3×117.4** | 559 → **481.6** |
| 375×667 battle | 64 → **150**（下限） | 153.1×64 → **153.2×150**（2.3 倍） | 44×64 → **153.2×48** | 50.6×64 → **72.6×94**（2.1 倍） | 591 → **505** |

「前」為實測，「後」為推估。deck 的 x 等於 shell 的 x（實測 15／20.9／15／28.4），寬等於 shell 寬（360／348.3／345／318.3），底邊為 832（390×844）或 655（375×667）。endless 搖桿區比現況窄 17px，但高度多 75px，面積仍增加 38%（390）、64%（375）。

## 4. 透明度與回饋

| 狀態 | 搖桿區 | 三鍵 |
|---|---|---|
| 閒置 | zone 底 `rgba(0,0,0,.18)`；八角底座（`::before`／`::after`）與箭頭 opacity `.35` | 按鈕 opacity `.55` |
| 按下 | `.deck-stick[data-direction]`：底座與箭頭 `.9`，搖桿頭 1；方向箭頭照舊亮 `--yellow`。`data-direction` 在有 route 但在死區內時值為 `neutral`，所以單一屬性選擇器就涵蓋「有 route」 | `[data-pressed]`：opacity `.9`，保留 `translateY(2px)` 下沉 |
| reduced-motion | 不畫殘影（現有規則）；閒置底座與按鈕改 `.6` | 閒置 `.6` |

兩種模式都**不設** opacity transition，也沒有呼吸燈等動畫，按下會立即回饋，截圖也保有決定性。opacity 只加在 zone 與按鈕上，不加在 `.touch-deck` 容器上，以免搖桿頭跟著變淡。

## 5. 遮擋

### 5.1 懸浮後位置（推估，無 safe-area）

| 畫面／模式 | 框 y | 玩家棋盤 y（列高） | 熱區頂 | 蓋棋盤底 | 右欄最低元素底 → 與熱區距離 |
|---|---|---|---|---|---|
| 390 endless | 59.8–832 | 69.8–553.8（40.3） | 612.6 | **0 列**（空 58.8px） | CHAIN 367.9 → 244.7px |
| 390 battle | 59.8–832 | CPU 69.8–293.3；玩家 305.3–711.7（33.9） | 663.2 | **1.43 列**（48.5px） | 玩家 side-head 472.7 → 190.5px |
| 375 endless | 55.3–655 | 65.3–519.3（37.8） | 481.6 | **1.00 列**（37.7px） | CHAIN 355.7 → 125.9px |
| 375 battle | 55.3–655 | CPU 65.3–226.0；玩家 238.0–530.3（24.4） | 505 | **1.04 列**（25.3px） | 玩家 side-head 380.8 → 124.2px |

其他元素：NEXT 在 390 endless 為 69.8–203.1，在 375 endless 為 65.3–190.9。battle 的玩家 NEXT 在 390 為 305.3–418.7，在 375 為 238.0–326.8。CPU NEXT 與 CPU side-head 都在 CPU 棋盤高度內。topbar 底 49.8／45.3。以上全部高於熱區頂，四種情況都沒蓋到生成列（最上 2 列）。

### 5.2 battle 的 safe-area 風險與上限公式

battle 的 `--pbw` 受高度限制（`(100dvh − 214px)/3.1`），所以玩家棋盤底到 shell 底的空白幾乎固定：`182 − topbar − safe-top − safe-bottom`，約 120px（390 時 topbar 37.8，375 時 33.3）。熱區最多蓋 2 列時，`deckh ≤ 空白 + pbw/3`。以有瀏海的 iPhone 全螢幕（safe-area 上 47、下 34，推估）為例，空白只剩約 63px。照原提案的 clamp 會蓋到 **3.1 列**，所以第 3 章的 battle 公式加了 `min(…)` 上限（同例算出約 131px，↺↻ 高 75px）。endless 在 390 寬時 `--pbw` 受寬度限制，空白有 221px 以上；375×667 加 safe-bottom 34 時約蓋 1.6 列，仍在上限內，所以 endless 不加上限公式。

### 5.3 可疊與不可疊

| 可疊（半透明熱區疊上去可以接受） | 不可疊（熱區 rect 與它相交就算驗收失敗） |
|---|---|
| 框底空石牆、框的金邊 | topbar（暫停、重新開始） |
| 玩家棋盤**底部 ≤ 2 列**（超過就降該模式 deckh 上限） | 玩家棋盤最上 2 列（生成列） |
| endless 右欄 CHAIN 以下的空白 | NEXT（玩家與 CPU） |
| battle 玩家 side-head 以下的右欄空白 | endless HUD 三塊（SCORE／HI-SCORE／CHAIN） |
| | battle 雙方 side-head（含 garbage badge） |
| | CPU 棋盤整塊 |

## 6. 不變項

- 判定與時序：死區 18／12、45° 扇區、leash 40、DAS 170／ARR 65（觸發在 0／235／300…）、`maxCatchUp` 2，以及右鍵在 `pointerdown` 觸發、不連發。
- 路由、第三指、`data-pressed`、`.game-shell.has-deck { touch-action: none }`、`touchstart`／`gesture*` 的 `preventDefault`，以及 blur／visibility／orientation／斷點／`lostpointercapture` 復位。
- `?controls=buttons`：不加 `has-deck`，原六鍵列留在版面內（第三列），原棋盤手勢照舊，本補遺的規則都不套用。
- 桌機（≥ 720px）：完全不變，桌機基線 diff 必須為 0。
- `--pbw` 三組公式、`scripts/visual.mjs`、`qa/baselines/`、diff 容差與 `SPEC.md` 都不改。

## 7. 驗收

| # | 項目 | 通過條件 |
|---|---|---|
| 1 | `npm test`、`npm run build` | 全過 |
| 2 | `npm run test:visual`（本機） | 桌機 5 場景 diff 0。手機場景因 `[data-action="left"]` 擷取失敗屬已知問題（原 PR 待決 2） |
| 3 | `node qa/tools/cdp-two-finger.mjs` | PASS。DOM 若變動可以更新 `qa/tools/`，並另外驗證 stick 拖出 zone 後仍收得到 move（capture 驗證，見第 1 章） |
| 4 | `capture-deck-mobile.mjs` 加 `visual.mjs compare --actual … --scenes mobile-endless,mobile-battle,mobile-pop-default,mobile-pop-reduced` | 產生手機前後對比圖交給 Weed。差異是預期內的，不覆寫基線 |
| 5 | 390×844 endless／battle 各一張閒置與按下截圖（stick 左推＋按住 ↻） | 閒置時半透明，按下時 `.9`、有下沉，看得到底下棋盤 |
| 6 | 熱區 rect（390×844、375×667 × 兩模式） | 與第 3 章的推估差 ≤ 1px。無水平捲動，熱區都在 viewport 內，`.controls button` 最小高 ≥ 44px |
| 7 | 遮擋量測（可沿用 `/workspace/scratch/puyo-dual-thumb-impl/overlay/measure-zones.mjs`） | 5.3「不可疊」相交數為 0，蓋棋盤底 ≤ 2 列 |
| 8 | 覆蓋層 | 選單、暫停、結算時 deck 完全在 `.overlay` rect 內，覆蓋層按鈕可點，點 deck 不觸發動作 |
| 9 | `?controls=buttons` | 手機仍是六鍵列在框下，量測值與 HEAD `b203b12` 相同 |

## 8. 待 Weed 決定

| # | 問題 | 選項與代價 |
|---|---|---|
| D15（新） | 懸浮後釋出的高度要不要拿來放大棋盤 | (a) 本次不放大（建議，本補遺的做法）。(b) battle 把 214 調小，例如改成 184：390 的 pbw 203.2 → 212.9（+9.7px），但棋盤底下移約 30px，蓋到 2.2 列，必須再降 deckh 或放棄 ≤ 2 列上限。(c) endless 在 390 寬時受 `100vw − 148px` 限制，高度多出來也用不到，要變大只能縮 `--colw`（同 D6），HUD 會變窄。(b)(c) 都會讓手機基線再變一次，也會增加棋盤被熱區蓋到的列數 |
| 原 PR-1 | 手機前後圖是否接受，再另開只含基線圖的 commit | 懸浮層版本的對比圖會取代 `qa/evidence/2026-12-01-dual-thumb/` 裡的舊圖 |
| 原 PR-2 | `scripts/visual.mjs` 手機場景用 `[data-action]` 操作，deck 版本擷取失敗 | 改腳本（例如改用鍵盤）或維持用 `qa/tools/capture-deck-mobile.mjs` 補擷取 |
| 原 PR-3 | `pointercancel` 只清該指標（原規格 3.5），還是清掉全部（8.2，現行實作） | 現行實作較保守，本補遺不改 |
