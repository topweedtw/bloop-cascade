# 雙拇指操控改懸浮層（feat/dual-thumb-controls）本機證據 — 2026-12-01

依 Weed 12/1 11:20 回饋：「對戰模式 方向操控區太小了 是否可以把方向操控區改成懸浮圖層？ 無盡模式雖然尺寸夠 如果改成懸浮模式 體驗會更好」。
規格補遺：`design/2026-12-01-dual-thumb-floating-overlay-addendum.md`。前一版（b203b12）證據在 `../2026-12-01-dual-thumb/`。
**未更新 `qa/baselines/`、未改 `scripts/visual.mjs`、diff 容差、`SPEC.md`、`--pbw` 三組公式。** 視覺測試只在本機跑，不進 CI。

## 熱區尺寸前後（CSS px，寬×高；前＝b203b12 實測 `before-b203b12.json`，後＝`overlay-metrics.json` 實測）
| 畫面／模式 | 搖桿區 | ⤓ 直落 | ↺／↻（各） |
|---|---|---|---|
| 390×844 對戰 | 168.1×64 → **168.1×168.8**（面積 2.6 倍） | 44×64 → **168.1×48** | 58.1×64 → **80.1×112.8**（2.4 倍） |
| 390×844 無盡 | 191.4×144 → **174×219.4**（1.4 倍） | 156.6×44 → **174×48** | 74.3×92 → **83×163.4**（2.0 倍） |
| 375×667 對戰 | 153.1×64 → **153.1×150**（2.3 倍） | 44×64 → **153.1×48** | 50.6×64 → **72.6×94**（2.1 倍） |
| 375×667 無盡 | 183.1×96 → **166.5×173.4**（1.6 倍） | 149.8×44 → **166.5×48** | 70.9×44 → **79.2×117.4**（3.0 倍） |

## 遮擋量測（`node qa/tools/measure-overlay.mjs`，`measure-overlay.txt`、`overlay-metrics.json`）
| 情境 | 不可疊元素相交 | 蓋棋盤底 | 對戰合成垃圾徽章時 |
|---|---|---|---|
| 390×844 無盡 | 0 | 0 列 | — |
| 390×844 對戰 | 0 | 1.43 列 | 1.43 列 |
| 375×667 無盡 | 0 | 1.00 列 | — |
| 375×667 對戰 | 0 | 1.04 列 | 1.78 列 |
| 375×559 無盡 | 0 | 1.35 列 | — |
| 375×559 對戰 | 0 | 0.41 列 | 1.92 列 |

不可疊＝topbar、生成列（最上 2 列）、雙方 NEXT、無盡 HUD 三塊、雙方 side-head／垃圾徽章、CPU 棋盤；上限蓋棋盤底 ≤ 2 列。所有情境無水平捲動、熱區都在視窗內、按鈕最小高 ≥ 44px。選單、暫停、結算三種遮罩都蓋住 deck（elementFromPoint 命中遮罩、`nav.controls.inert`），恢復遊玩後 inert 解除。`?controls=buttons`：六鍵列仍在版面內，controls y 768／高 64，與 b203b12 相同。

## 截圖（390×844 @2x）
- `390-battle-idle.png`、`390-battle-pressed.png`（搖桿左推＋按住 ↻）
- `390-endless-idle.png`、`390-endless-pressed.png`
- 前一版對照：`before-b203b12-390-*.png`

透明度：閒置搖桿底座／箭頭 .35、按鍵 .55；按下 .9（按鍵保留下沉）；reduced-motion 閒置 .6、無殘影；無 transition／動畫。

## 自測
- `npm test`：285 passed；`npm run build`：通過。
- `npm run test:visual`（`test-visual.txt`）：桌機 5 場景 diff 0（PASS）。mobile-menu 0.0357（預期：deck 懸浮在選單遮罩下）。手機遊戲 4 場景仍因 `scripts/visual.mjs` 找不到 `[data-action="left"]` 擷取失敗（已知，原 PR 待決 2；報表中這 4 列的 PASS 是沿用舊 actual 圖，不代表本次）。
- `node qa/tools/cdp-two-finger.mjs`（`cdp-two-finger.txt`）：9 項 PASS，含 zone 上 pointer capture 拖出前後皆持有、拖出搖桿區仍收到同座標 move；390×844 幾何上拖出點落在上方扇區，所以驗證的是方向轉為 `neutral` 並保有 `--origin-y`（見 `qa/tools/README.md`）。
- `capture-deck-mobile.mjs` → `visual.mjs compare --actual`：`mobile-*.compare.png`（左基線、中本次、右差異），`mobile-compare-report.md`。差異為預期：棋盤區靠上、deck 改懸浮；棋盤尺寸不變（無盡 242×484、對戰 203.2×406.4），盤面內容與基線相同。

| 場景 | diff ratio |
|---|---|
| mobile-menu | 0.0357 |
| mobile-endless | 0.4319 |
| mobile-battle | 0.2898 |
| mobile-pop-default | 0.5427 |
| mobile-pop-reduced | 0.5528 |

## 審查
跨家族：agy「Gemini 4 Neon (XHigh)」唯讀。第 1 輪 `review1-gemini-neon.md`（修正後可合併；阻擋 0、應修 4、建議 3，已修），第 2 輪見 `review2-gemini-neon.md`。

## 限制
headless Chrome，無 safe-area、無真機；iOS Safari 動態字級、工具列展開與真機手感未驗（合併前 Safari 抽查，待 Weed）。第 2 輪審查提醒：視窗高 601–650px（例如 Safari 工具列半收合）且對戰出現垃圾徽章時，短螢幕規則不生效，推估最多可能蓋到約 3 列，一併列入 Safari 抽查。
