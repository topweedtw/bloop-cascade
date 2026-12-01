可合併

## 第 1 輪各點狀態

| 第 1 輪項目 | 狀態 | 複審確認摘要 |
|---|---|---|
| 應修 1：雙指工具拖出與 capture 驗證盲點 | 已解決 | [cdp-two-finger.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/cdp-two-finger.mjs#L104-L172) 已改驗 `.deck-stick.hasPointerCapture(idA)`（按下後、拖出前、拖出後、放開解除），並明確分支驗證狀態轉移（390×844 走 `neutral`＋`--origin-y` 非空）且移除重複查詢；[cdp-two-finger.log](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/cdp-two-finger.log#L1-L11) 9 項全 PASS，[qa/tools/README.md](file:///workspace/scratch/puyo-dual-thumb/qa/tools/README.md#L42-L44) 亦誠實標註觸控隱式 capture 限制。 |
| 應修 2：覆蓋層、`#gameover-overlay`、`buttons` 與垃圾徽章驗收不足 | 已解決 | [measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L73-L101) 與 [measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L172-L222) 已補齊三種遮罩的 `elementFromPoint` 與 `inert` 檢查（暫停依 [main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L369) 既有「點背景即繼續」設計採不 tap 合理）、真實直落觸發結算、對戰三尺寸 `syntheticGarbage`、`375×559` 與 `buttons` 全項斷言；[measure-overlay.log](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/measure-overlay.log#L1-L8) 全 PASS。 |
| 應修 3：透明容器 capture 與縫隙 Safari 手勢防護 | 已解決 | [touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L64-L65)、[touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L108-L142)、[touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L181-L218) 改以 `Map<number, Element>` 在 `zone` 上 `setPointerCapture`（含 `try/catch`），`up`/`reset`/`cleanup` 釋放順序防重入、`lostpointercapture` 正常冒泡復位；`gestureHost`（`.game-shell`）掛載 `gesturestart`/`gesturechange` 並於 cleanup 完整移除；[style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L184) 補上 `user-select`/`-webkit-touch-callout`。 |
| 應修 4：短螢幕 `100dvh` 超過蓋 2 列上限 | 已解決 | [style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L238-L244) 新增 `@media (max-width: 719px) and (max-height: 600px)`，順序位於基礎規則後、權重與原規則對齊（battle `(0,4,0)` > endless `(0,2,1)`）；實測 [overlay-metrics.json](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/overlay-metrics.json#L1651-L2487) `375×559` endless 蓋 1.35 列、battle 蓋 0.41 列（合成垃圾 1.92 列），且未影響 `390×844`、`375×667`、桌機與 `?controls=buttons`。 |
| 建議 1：閒置搖桿辨識度與可發現性 | 已解決 | [style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L197) 加上不影響盒模型的內縮淡邊框 `outline`，[style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L212) 將閒置箭頭提亮為 `--gold`（與 `[data-direction]` 互斥無權重衝突）；檢視 [390-endless-idle.png](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/390-endless-idle.png) 與 [390-battle-idle.png](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/390-battle-idle.png) 辨識度明確改善。 |
| 建議 2：覆蓋層開啟時 `nav.controls.inert` 焦點隔離 | 已解決 | [main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L65) 與 [main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L128-L134) 統一於初始與 `setHidden()` 同步 `controls.inert`；所有開啟遮罩路徑（[main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L226-L233)、[main.ts](file:///workspace/scratch/puyo-dual-thumb/src/main.ts#L253-L294)）皆先 `resetDeck()` 釋放指標與計時器再設 `inert = true`，解除遮罩皆於 `click` 發生不洩漏殘留觸控；[test-visual.log](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/test-visual.log#L37-L41) 桌機 5 場景 diff 0。 |
| 建議 3：JSON 重複與 Safari 真機抽查 | 已解決 | [measure-overlay.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/measure-overlay.mjs#L185-L194) 已去除 `analysis.checks` 重複輸出；iOS Safari 動態字級／工具列與真機手感已記錄於 [qa/evidence/2026-12-01-dual-thumb-overlay/README.md](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/README.md#L51-L52) 待合併前抽查。 |

## 阻擋

無

## 應修

無

## 建議

1. **[qa/evidence/2026-12-01-dual-thumb-overlay/README.md](file:///workspace/scratch/puyo-dual-thumb/qa/evidence/2026-12-01-dual-thumb-overlay/README.md#L37) — 雙指工具結果摘要與實際分支不符**
   - **理由**：該行描述「拖出搖桿區仍收到 move 且方向為左」，但在 `390×844` 視窗下 [cdp-two-finger.mjs](file:///workspace/scratch/puyo-dual-thumb/qa/tools/cdp-two-finger.mjs#L144-L146) 的 `leftRoute` 為 `false`（`102 - 158.72 < 1`），實際驗證的是上方扇區 `neutral` 與 `--origin-y` 存在（[qa/tools/README.md](file:///workspace/scratch/puyo-dual-thumb/qa/tools/README.md#L44) 已正確說明）。
   - **修法**：將該行「且方向為左」改為「且於上方扇區正確轉為 `neutral`（保留 `--origin-y`）」以與實作及工具說明一致。

2. **[src/ui/touch-deck.ts](file:///workspace/scratch/puyo-dual-thumb/src/ui/touch-deck.ts#L131-L136) — `captureEl` 的 `deck.contains(zone)` 守衛對齊**
   - **理由**：第 132 行以 `zone && deck.contains(zone)` 確保 `target` 只取自本 `deck` 內的 `[data-zone]`，第 136 行卻直接寫 `const captureEl = zone ?? deck;`。現行 DOM 外層無 `[data-zone]` 不會誤觸，但兩行條件略有落差。
   - **修法**：第 136 行改為 `const captureEl = zone && deck.contains(zone) ? zone : deck;`。

3. **[src/style.css](file:///workspace/scratch/puyo-dual-thumb/src/style.css#L238-L244) — `601–650px` 高度帶的階梯過渡觀察（併入既有 Safari 抽查）**
   - **理由**：`max-height: 600px` 在 `600px → 601px` 處會使 battle `--deckh` 由 `108px` 直接跳回 `150px`；若 iOS Safari 工具列半收合使 `100dvh` 落在約 `601–650px` 且場上同時出現 `#cpu-garbage`，對戰底部覆蓋可能暫時超過 2 列（如 `375×601` 推估約 3.2 列）。
   - **修法**：不影響現行目標尺寸（`390×844`、`375×667`、`375×559`），併入合併前 Safari 工具列收合抽查即可；若真機有感再考慮調高短螢幕斷點或平滑化下限。
