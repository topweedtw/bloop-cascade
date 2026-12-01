# 雙拇指操控（feat/dual-thumb-controls）本機視覺證據 — 2026-12-01

基底 `192c04b`。**未更新 `qa/baselines/`**，等 Weed 看圖同意。視覺測試只在本機跑，不進 CI。

## `npm run test:visual`（本機）
- desktop-battle / endless / menu / pop-default / pop-reduced：**全部 PASS（diff 0）**，桌機不變。
- mobile-menu：FAIL（預期），deck 在選單畫面也顯示，取代六鍵列；棋盤尺寸不變。
- mobile-endless / battle / pop-default / pop-reduced：擷取階段報 `missing control [data-action="left"]`。
  原因：`scripts/visual.mjs` 用六鍵列的 `[data-action]` 按鈕操作棋子，手機改成 deck 後沒有那些按鈕。依規定不改 `scripts/visual.mjs`。
  （報告表中這四場景顯示 PASS 是沿用舊的 actual 圖，不代表本次結果。）

## 補擷取：`qa/tools/capture-deck-mobile.mjs`
同 SEED、同步數，只把按鍵改成鍵盤事件，擷取四個手機場景，再用 `node scripts/visual.mjs compare --actual <dir>` 與基線比對，產生本資料夾的 `*.compare.png`（左＝基線、中＝本次、右＝差異）。

| 場景 | diff ratio | 判斷 |
|---|---|---|
| mobile-menu | 0.105 | 預期：底部六鍵列換成 deck；石牆框變矮，棋盤位置上移 |
| mobile-endless | 0.298 | 預期：deck 高 144px；棋盤仍 242×484，因框內置中而上移約 40px，盤面內容與基線相同 |
| mobile-battle | 0.158 | 預期：deck 單排 64px（D13）；玩家棋盤仍 203.2×406.4，`--pbw` 公式未改 |
| mobile-pop-default | 0.384 | 預期：同 endless 的位移，消除動畫內容相同 |
| mobile-pop-reduced | 0.382 | 同上 |

量測見 `deck-metrics.json`：四場景皆無水平捲動、deck 未超出畫面、`.controls button` 最小高度 endless 44px、battle 64px（≥44px）。

## 待 Weed 決定
1. 是否接受上述手機前後圖，再另開只含基線的 commit。
2. `scripts/visual.mjs` 手機場景操作方式要不要改（例如改用鍵盤），否則 deck 版本下手機遊戲場景無法由 `test:visual` 擷取。本 PR 未改。
